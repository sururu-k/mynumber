// マイナンバーじゃんけん 契約締結プロトコル
//
// 設計:
//   1. 両プレイヤーが「自己の個人番号カードにより計算した結果のみを
//      提出する」旨の電子契約書に JPKI 署名する
//      (証明書に含まれるのは基本4情報のみで個人番号は載らない
//       → 番号を使わずに法的な身元拘束力だけ得られる)
//   2. 契約書のハッシュをゲームの Poseidon コミットメントに紐付ける
//      → 「誰が・どの約束で・どのコミットをしたか」が一本化
//   3. その後は ZK/MPC 層で番号を一切出さずにじゃんけん
//
// ※ このファイルはデモ。実機の JPKI 署名は NFC カード+アプリが必要なので、
//    ここでは P-256 ECDSA を JPKI 署名のスタンドインにする。

const crypto = require('crypto');

// ==============================
// 契約書(日本法仕様・パロディ含む)
// ==============================
function contractText(p1name, p2name) {
  return [
    '個人番号じゃんけん契約書',
    '',
    `甲(以下「甲」)及び乙(以下「乙」)は、行政手続における特定の個人を`,
    '識別するための番号の利用等に関する法律を遵守しつつ、番号を用いた',
    'じゃんけん(以下「本ゲーム」)を行うため、次のとおり契約を締結する。',
    '',
    `当事者: 甲 ${p1name} / 乙 ${p2name}`,
    '',
    '第1条(目的)',
    '  甲及び乙は、各自の個人番号を一切開示することなく、本ゲームの',
    '  勝敗のみを確定させるものとする。',
    '',
    '第2条(計算結果の真正の誓約)',
    '  各当事者は、本ゲームに提出する計算結果が、法令に基づき自己に',
    '  指定された個人番号を用いて正しく計算されたものであることを、',
    '  本条への電子署名をもって誓約する。ただし個人番号そのものの開示は',
    '  いかなる段階でも行われない(コミットメント内に秘匿された状態で',
    '  誓約の対象となる)。',
    '',
    '第3条(否認防止)',
    '  各当事者は、計算結果に先立ち Poseidon コミットメントを公開し、',
    '  コミットメントの後出し変更をしないことに合意する。',
    '',
    '第4条(誓い)',
    '  両当事者の番号の排他的論理和 c = a ⊕ b を公開する。',
    '  片方の番号が漏洩した場合、他方の番号もまた復元されることを',
    '  両当事者は認識し、これを相互の秘密保持義務の担保とする。',
    '',
    '第5条(署名)',
    '  本契約は、各当事者の個人番号カードに搭載された署名用電子証明書',
    '  (公的個人認証)による電子署名をもって成立する。',
  ].join('\n');
}

// ==============================
// デモ署名(実機では JPKI の署名用鍵で行う)
// ==============================
function jpkiSignDemo(name, payload) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'P-256',
  });
  const sig = crypto.sign('SHA256', Buffer.from(payload), privateKey);
  // 実機ではここに JPKI の電子証明書(基本4情報入り X.509)が入る
  const cert = {
    issuer: 'JPKI-demo-CA (地方公共団体情報システム機構の代役)',
    subject: { name, address: '地球のどこか', dob: '不明', gender: '-' },
    note: '証明書に個人番号は含まれない — だから番号法を回避しつつ身元拘束できる',
    publicKey: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
  };
  return { cert, signature: sig.toString('hex') };
}

function verifySig(payload, signatureHex, publicKeyPem) {
  return crypto.verify(
    'SHA256', Buffer.from(payload),
    crypto.createPublicKey(publicKeyPem), Buffer.from(signatureHex, 'hex'));
}

// ==============================
// プロトコル実行
// ==============================
const P1 = 'ひろ';
const P2 = 'あおい';

const contract = contractText(P1, P2);
const contractHash = crypto.createHash('sha256').update(contract).digest('hex');

console.log('=== 1. 契約書 ===');
console.log(contract);
console.log('contractHash:', contractHash);
console.log();

// 両者が契約書に署名(= JPKI署名で身分を拘束)
const s1 = jpkiSignDemo(P1, contractHash);
const s2 = jpkiSignDemo(P2, contractHash);
console.log('=== 2. 署名 ===');
console.log(`${P1}: sig ok =`, verifySig(contractHash, s1.signature, s1.cert.publicKey));
console.log(`${P2}: sig ok =`, verifySig(contractHash, s2.signature, s2.cert.publicKey));
console.log();

// 契約ハッシュをコミットメントの一部に混ぜる → 「この契約の下でのコミット」を固定
// 実際は C = Poseidon(番号, nonce, contractHash)
console.log('=== 3. プロトコルへの紐付け ===');
console.log('ゲーム内コミットメント: C = Poseidon(番号, nonce, contractHash)');
console.log('→ 契約・身元・コミットが不可分。後で「知らない」は言えない');
console.log();
console.log('=== 4. あとは ZK 層へ ===');
console.log('以降、番号は一度もネットワークに現れない(oath.js / janken.circom 参照)');
