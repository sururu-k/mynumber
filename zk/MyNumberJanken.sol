// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IGroth16Verifier {
    function verifyProof(
        uint256[2] calldata _pA,
        uint256[2][2] calldata _pB,
        uint256[2] calldata _pC,
        uint256[2] calldata _pubSignals
    ) external view returns (bool);
}

/// @title マイナンバーじゃんけん (commit-reveal + ZK)
/// @notice 各プレイヤーは Poseidon(番号12桁, nonce) をコミットし、
///         リビール時に「コミットした番号の桁和 mod 3 = 手」のGroth16証明を出す。
///         番号自体はチェーン上に一切現れない(手とコミットのみ公開)。
contract MyNumberJanken {
    IGroth16Verifier public immutable verifier;

    enum Phase { Waiting, Committed, Revealed }
    enum Result { None, Draw, P1Win, P2Win }

    struct Game {
        address p1;
        address p2;
        uint256 commit1;   // Poseidon コミットメント(field要素)
        uint256 commit2;
        uint8 hand1;       // 0/1/2 (証明で検証済み)
        uint8 hand2;
        bool revealed1;
        bool revealed2;
        Result result;
    }

    uint256 public nextGameId;
    mapping(uint256 => Game) public games;

    event Created(uint256 indexed gameId, address indexed p1, uint256 commitment);
    event Joined(uint256 indexed gameId, address indexed p2, uint256 commitment);
    event Revealed(uint256 indexed gameId, address indexed player, uint8 hand);
    event Resolved(uint256 indexed gameId, Result result);

    constructor(address _verifier) {
        verifier = IGroth16Verifier(_verifier);
    }

    /// @notice ゲームを作ってコミット(commitment = Poseidon(d0..d11, nonce))
    function create(uint256 commitment) external returns (uint256 gameId) {
        gameId = nextGameId++;
        Game storage g = games[gameId];
        g.p1 = msg.sender;
        g.commit1 = commitment;
        emit Created(gameId, msg.sender, commitment);
    }

    /// @notice 2人目が参加してコミット
    function join(uint256 gameId, uint256 commitment) external {
        Game storage g = games[gameId];
        require(g.p1 != address(0), "no game");
        require(g.p2 == address(0), "full");
        require(msg.sender != g.p1, "same player");
        g.p2 = msg.sender;
        g.commit2 = commitment;
        emit Joined(gameId, msg.sender, commitment);
    }

    /// @notice 証明を出して手を確定させる。_pubSignals = [commitment, hand]
    function reveal(
        uint256 gameId,
        uint256[2] calldata a,
        uint256[2][2] calldata b,
        uint256[2] calldata c,
        uint256[2] calldata pubSignals
    ) external {
        Game storage g = games[gameId];
        require(msg.sender == g.p1 || msg.sender == g.p2, "not player");

        uint256 expectedCommit = msg.sender == g.p1 ? g.commit1 : g.commit2;
        require(pubSignals[0] == expectedCommit, "commit mismatch");
        require(verifier.verifyProof(a, b, c, pubSignals), "bad proof");

        uint8 hand = uint8(pubSignals[1]);
        if (msg.sender == g.p1) {
            require(!g.revealed1, "already revealed");
            g.revealed1 = true;
            g.hand1 = hand;
        } else {
            require(!g.revealed2, "already revealed");
            g.revealed2 = true;
            g.hand2 = hand;
        }
        emit Revealed(gameId, msg.sender, hand);

        if (g.revealed1 && g.revealed2) {
            _resolve(g, gameId);
        }
    }

    /// (h1 - h2) mod 3 == 1 なら p1 の勝ち、2 なら p2 の勝ち
    function _resolve(Game storage g, uint256 gameId) internal {
        uint256 diff = (uint256(g.hand1) + 3 - uint256(g.hand2)) % 3;
        g.result = diff == 0 ? Result.Draw
                 : diff == 1 ? Result.P1Win
                 : Result.P2Win;
        emit Resolved(gameId, g.result);
    }
}
