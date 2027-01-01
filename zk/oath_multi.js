// マイナンバー誓い + じゃんけん: N者MPCデモ
//
// oath.js のN人版。n-out-of-n 加法シェア:
//   - 番号(40bit整数)→ GF(2) ビットシェア    : c = a₁ ⊕ a₂ ⊕ … ⊕ aₙ を線形評価
//   - 各桁(12桁)     → Z_3 加法シェア         : hᵢ = 桁和 mod 3 を線形評価
//
// N人版の追加の性質:
//   - k人分の番号が漏洩しても、隠れているのが ≥2 人ならその「XOR」しかバレない
//     → 最後の1人以外が全員バレるまで誰も死なない人質構造
//   - 実運用(非対話・悪意耐性・結果だけ公開)には閾値LWE-FHEに載せる想定。
//     ここではシェアの数学的部分のみシミュレート

const BITS = 40; // 12桁最大 ~10^12 < 2^40

const rand = {
  bit: () => (Math.random() < 0.5 ? 0 : 1),
  z3: () => Math.floor(Math.random() * 3),
};

const toBits = (x, n) => x.toString(2).padStart(n, '0').split('').map(Number);
const toDigits = x => x.toString().padStart(12, '0').split('').map(Number);
const xorAll = arrs => arrs.reduce((acc, a) => acc.map((b, i) => b ^ a[i]));

// --- n-out-of-n シェア ---
// bits: GF(2) で share[0] ⊕ share[1] ⊕ … ⊕ share[n-1] = x
function shareBits(x, n) {
  const shares = [];
  let acc = new Array(x.length).fill(0);
  for (let i = 0; i < n - 1; i++) {
    const s = Array.from({length: x.length}, rand.bit);
    shares.push(s);
    acc = acc.map((b, j) => b ^ s[j]);
  }
  shares.push(x.map((b, j) => b ^ acc[j]));
  return shares;
}
// digits: Z_3 で share の総和 ≡ x (mod 3)
function shareZ3(digits, n) {
  const shares = [];
  let acc = new Array(digits.length).fill(0);
  for (let i = 0; i < n - 1; i++) {
    const s = Array.from({length: digits.length}, rand.z3);
    shares.push(s);
    acc = acc.map((x, j) => (x + s[j]) % 3);
  }
  shares.push(digits.map((d, j) => (d - acc[j] + 9) % 3));
  return shares;
}

// ==============================
// プレイヤー(それぞれ自分の番号だけ知っている)
// ==============================
const players = [
  { name: 'ひろ',   num: 147363552120n },
  { name: 'あおい', num: 977483806896n },
  { name: 'C',      num: 717218657631n },
  { name: 'D',      num: 424242424242n },
];
const N = players.length;

// --- 各自がシェアを生成し、リング状に1枚ずつ配る ---
// 各者 i は「他人 j のシェアのうち j≠i のもの」…実際の配布は MPC 実行主体間。
// ここでは「公開されるのは各シェアをまとめて評価した結果だけ」として進める。
const bitShares = players.map(p => shareBits(toBits(p.num, BITS), N));
const z3Shares  = players.map(p => shareZ3(toDigits(p.num), N));

// ==============================
// (1) N人XOR誓い: c = ⊕ᵢ aᵢ
// ==============================
// c のシェア k = ⊕ᵢ bitShares[i][k] → 全部開くと c
const cShares = Array.from({length: N}, (_, k) =>
  xorAll(bitShares.map(s => s[k])));
const c = xorAll(cShares);
const cNum = BigInt('0b' + c.join(''));

// 検算
const directC = players.reduce((acc, p) => acc ^ p.num, 0n);

// ==============================
// (2) 手 = 桁和 mod 3 / 勝敗
// ==============================
const hands = players.map((_, i) => {
  const shares = z3Shares[i].map(s => s.reduce((a, b) => a + b, 0) % 3);
  return shares.reduce((a, b) => a + b) % 3;
});

// N人じゃんけん: 手が1種→あいこ / 3種全部→あいこ / 2種→勝ち手のプレイヤーが勝利
const present = [...new Set(hands)];
let outcome;
if (present.length !== 2) {
  outcome = 'あいこ';
} else {
  const [x, y] = present;
  // (x - y) mod 3 == 1 なら x の勝ち
  const winHand = (x - y + 3) % 3 === 1 ? x : y;
  const winners = players.filter((_, i) => hands[i] === winHand).map(p => p.name);
  outcome = `手${winHand} の勝ち → ${winners.join(', ')}`;
}

// ==============================
// 出力
// ==============================
console.log('=== 公開されるものだけ ===');
console.log('c = a₁⊕…⊕a' + N + ' :', cNum.toString());
players.forEach((p, i) => console.log(`${p.name} の手:`, hands[i]));
console.log('勝敗:', outcome);
console.log();
console.log('=== 検証 ===');
console.log('c == ⊕ aᵢ 直接計算:', cNum === directC);
console.log('各手が正しい:', players.every((p, i) =>
  hands[i] === toDigits(p.num).reduce((a, b) => a + b) % 3));
console.log();
console.log('=== 誓いの効力(N人版) ===');
console.log('仮に3人の番号が漏洩すると残りの1人は即特定:');
const leaked = [0, 1, 2].map(i => players[i].num);
const exposed = players[3].num === (leaked.reduce((a, b) => a ^ b) ^ cNum);
console.log('  c ⊕ (a₁⊕a₂⊕a₃) =', (leaked.reduce((a, b) => a ^ b) ^ cNum).toString(),
            '(= Dの番号:', exposed, ')');
console.log('一方2人しか漏洩しなければ残り2人の「XOR」しか分からず個人は守られる:');
const leak2 = players[0].num ^ players[1].num;
console.log('  c ⊕ (a₁⊕a₂) =', (leak2 ^ cNum).toString(), '(= a₃⊕a₄:',
            (leak2 ^ cNum) === (players[2].num ^ players[3].num), ') — これだけでは2人とも特定不能');
