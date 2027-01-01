pragma circom 2.0.0;

include "poseidon.circom";
include "comparators.circom";
include "bitify.circom";

/*
 * マイナンバーじゃんけん ZK回路
 *
 * 公開入力: commitment, hand
 * 秘密入力: d[12] (番号の各桁), nonce
 *
 * 証明する内容:
 *   1. commitment = Poseidon(d[0..11], nonce)   … コミットとの一致(否認防止)
 *   2. 全桁が 0–9 かつ 末尾桁が公式算式の検査用数字 … 「有効な形式」の番号
 *   3. hand = (d[0]+…+d[11]) mod 3              … じゃんけんの手
 *      (Lean の hand_eq_digit_sum により = 番号 mod 3)
 */
template JankenCommit() {
    signal input d[12];          // private
    signal input nonce;          // private
    signal input commitment;     // public
    signal input hand;           // public (0,1,2)

    var W[11] = [6, 5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

    // --- 1. 全桁 0–9 ---
    component bound[12];
    component isDigit[12];
    var digitSum = 0;
    var weighted = 0;
    for (var i = 0; i < 12; i++) {
        bound[i] = Num2Bits(4);        // d[i] < 16
        bound[i].in <== d[i];
        isDigit[i] = LessThan(4);      // d[i] < 10
        isDigit[i].in[0] <== d[i];
        isDigit[i].in[1] <== 10;
        isDigit[i].out === 1;
        digitSum += d[i];
        if (i < 11) weighted += W[i] * d[i];
    }

    // --- 2. 検査用数字 (総務省令第85号 第5条) ---
    // r = weighted mod 11 (非決定的 witness + 商で拘束)
    signal r; signal q;
    r <-- weighted % 11;
    q <-- weighted \ 11;
    weighted === q * 11 + r;
    component rBound = Num2Bits(4);   // r < 16
    rBound.in <== r;
    component rLt = LessThan(4);      // r < 11
    rLt.in[0] <== r;
    rLt.in[1] <== 11;
    rLt.out === 1;

    // check = (r ≤ 1) ? 0 : 11 − r
    component leq1 = LessThan(4);     // r < 2
    leq1.in[0] <== r;
    leq1.in[1] <== 2;
    d[11] === (1 - leq1.out) * (11 - r);

    // --- 3. hand = digitSum mod 3 ---
    signal h3; signal q3;
    h3 <-- digitSum % 3;
    q3 <-- digitSum \ 3;
    digitSum === q3 * 3 + h3;
    component hBound = Num2Bits(2);   // h3 < 4
    hBound.in <== h3;
    component hLt = LessThan(2);      // h3 < 3
    hLt.in[0] <== h3;
    hLt.in[1] <== 3;
    hLt.out === 1;
    hand === h3;

    // --- 4. コミットメント ---
    component hash = Poseidon(13);
    for (var i = 0; i < 12; i++) {
        hash.inputs[i] <== d[i];
    }
    hash.inputs[12] <== nonce;
    commitment === hash.out;
}

component main { public [commitment, hand] } = JankenCommit();
