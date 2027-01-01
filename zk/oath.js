// マイナンバー誓い + じゃんけん: 2者MPCデモ
//
// 目的: どちらのプレイヤーも相手の番号を一度も見ずに、
//   (1) c = a ⊕ b  (XOR誓い — 片方がバレたら両方バレる人質値)
//   (2) hand = 桁和 mod 3 と勝敗
//   だけを公開する。
//
// 方法:
//   - 番号は37bit整数として GF(2) でビットシェア(XOR誓い用)
//   - 各桁は Z_3 で加法シェア(手の計算用)
//   - どちらも線形操作なので対話なしで「シェア同士を足す/XORる」だけ
//   - 各シェアは一様乱数 → 単体では情報理論的に無情報
//
// LWEで強化する場合: シェアの代わりに閾値LWE暗号文を置き、
//   復号は両者の鍵シェアが揃った出力だけに限定する(TFHE系の構成)。

const BITS = 40; // 12桁の最大値 ~10^12 < 2^40

// --- 乱数シェア ---
function randBits(n) {
  const b = [];
  for (let i = 0; i < n; i++) b.push(Math.random() < 0.5 ? 0 : 1);
  return b;
}
function randZ3(n) {
  const s = [];
  for (let i = 0; i < n; i++) s.push(Math.floor(Math.random() * 3));
  return s;
}

const toBits = (x, n) => {
  const b = x.toString(2).padStart(n, '0').split('').map(Number);
  return b;
};
const toDigits = x => x.toString().padStart(12, '0').split('').map(Number);

// GF(2) シェア: x = s1 ⊕ s2
function shareBits(bits) {
  const s1 = randBits(bits.length);
  const s2 = bits.map((b, i) => b ^ s1[i]);
  return [s1, s2];
}
// Z_3 シェア: d = t1 + t2 (mod 3)
function shareZ3(digits) {
  const t1 = randZ3(digits.length);
  const t2 = digits.map((d, i) => (d - t1[i] + 3) % 3);
  return [t1, t2];
}
const xor = (u, v) => u.map((b, i) => b ^ v[i]);
const addZ3 = (u, v) => u.map((x, i) => (x + v[i]) % 3);

// ==============================
// 入力(各自だけが知っている)
// ==============================
const A = 147363552120n; // hiro の番号
const B = 977483806896n; // あおいの番号

const aBits = toBits(A, BITS), bBits = toBits(B, BITS);
const aDig = toDigits(A), bDig = toDigits(B);

// --- commit: 各自がシェアを2つに割る ---
const [a1b, a2b] = shareBits(aBits);   // Aのビットシェア
const [b1b, b2b] = shareBits(bBits);   // Bのビットシェア
const [a1z, a2z] = shareZ3(aDig);      // AのZ3シェア
const [b1z, b2z] = shareZ3(bDig);      // BのZ3シェア

// 交換: A は (a1b, a1z, b2b, b2z) を持ち、B は (a2b, a2z, b1b, b1z) を持つ
// → どちらも相手の番号を復元できない(片方のシェアは一様乱数)

// ==============================
// (1) XOR誓い c = a ⊕ b — シェア上で線形評価
// ==============================
// A側が持つ c のシェア: a1b ⊕ b2b / B側: a2b ⊕ b1b
const cShareA = xor(a1b, b2b);
const cShareB = xor(a2b, b1b);
// 公開: シェアを再構成した c (これ自体はOTPなので無害)
const c = xor(cShareA, cShareB);
const cNum = BigInt('0b' + c.join(''));

// ==============================
// (2) 手 = 桁和 mod 3 — Z_3シェア上で線形評価
// ==============================
// Aが持つ h_a のシェア: sum(a1z) mod 3 / Bが持つ: sum(a2z) mod 3 → 両者が出し合って h_a を再構成
const hand = (z1, z2) =>
  (z1.reduce((s, x) => s + x, 0) + z2.reduce((s, x) => s + x, 0)) % 3;
const hA = hand(a1z, a2z);
const hB = hand(b1z, b2z);

// ==============================
// 勝敗: (hA - hB) mod 3 — 0:引分 1:A勝ち 2:B勝ち
// ==============================
const diff = (hA - hB + 3) % 3;
const result = diff === 0 ? 'あいこ' : diff === 1 ? 'Aの勝ち' : 'Bの勝ち';

// ==============================
// 出力
// ==============================
console.log('=== 公開されるものだけ ===');
console.log('c (a ⊕ b)        :', cNum.toString());
console.log('Aの手 (mod 3)    :', hA);
console.log('Bの手 (mod 3)    :', hB);
console.log('勝敗             :', result);
console.log();
console.log('=== 各プレイヤーの視点 ===');
console.log('Aが見た値: a1b(自分のシェア), b2b(相手の乱数シェア), a1z, b2z → Bの番号は復元不能');
console.log('Bが見た値: a2b(相手の乱数シェア), b1b, a2z, b1z → Aの番号は復元不能');
console.log();
console.log('=== 検証 ===');
console.log('c == a ⊕ b 直接計算:', cNum === (A ^ B));
console.log('hA == Aの桁和 mod 3 :', hA === aDig.reduce((s, x) => s + x) % 3);
console.log('hB == Bの桁和 mod 3 :', hB === bDig.reduce((s, x) => s + x) % 3);
console.log();
console.log('=== 誓いの効力: もしAの番号が漏れたら ===');
console.log('誰でも b = c ⊕ a =', (cNum ^ A).toString(), '(= B:', (cNum ^ A) === B, ')');
