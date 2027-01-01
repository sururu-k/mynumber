// ZKBoo (MPC-in-the-head) による個人番号じゃんけん証明
// — ハッシュのみで構成 = 耐量子 —
//
// 証明したい文:
//   「コミットした番号 d[0..11] は (a) 全桁 0–9, (b) 末尾桁が総務省令の
//    検査用数字, (c) 桁和 mod 3 = hand(公開値)」
//
// 回路 (体 GF(p), p = 2^31-1):
//   - 桁の範囲:  d·(d-1)·…·(d-9) = 0          … 9乗算ゲート×12桁
//   - 検査: S = Σ wᵢdᵢ, S = 11q + r, r∈{0..10} (11根の積=0),
//           check = (r≤1 ? 0 : 11−r) == d[11]   (leq1フラップ + 乗算)
//   - 手:     T = Σ dᵢ, T = 3u + h, h∈{0,1,2}
//   → 約124乗算ゲート、残りは線形(シェア上ローカル計算)
//
// ZKBoo:
//   proverは入力を3者に加法シェアし、仮想MPC評価のview(入力シェア・
//   乱数テープ・各乗算の出力シェア)を3つ作り SHA-256 でコミット。
//   verifierのチャレンジ e に対し view_e, view_{e+1} と、
//   view_{e+2} の「出力シェアだけ」を開示(別コミットで固定)。
//   整合していないviewが1つでもあれば 2/3 の確率で検出 → Rラウンド反復。
//
// ※ 教科書的ZKBooの出力シェアは開示のみだが、開いた側と辻褄が合わせ
//   放題になる穴があるので、ここでは全出力シェアを事前に個別コミット
//   してから開く版(健全性を補強)で実装。

const crypto = require('crypto');
const P = 2147483647n;                       // 2^31-1 (素数)
const mod = a => ((a % P) + P) % P;
const rnd = () => BigInt('0x' + crypto.randomBytes(16).toString('hex')) % P;
const H = s => crypto.createHash('sha256').update(s).digest('hex');

// ============ 回路ビルダ ============
const wires = [];      // {t:'in'} | {t:'lin',terms:[[idx,c]],c0} | {t:'mul',a,b}
const gates = [];      // {a,b,out}
const inputs = [];     // wire idx
const outputs = [];    // {wire, expect}
const vals = [];       // 実値(witness評価用)

const inw  = v => { vals.push(v); inputs.push(wires.length); wires.push({t:'in'}); return wires.length - 1; };
const lin  = (terms, c0=0n) => { const v = mod(terms.reduce((s,[i,c])=>s+c*vals[i], c0)); vals.push(v); wires.push({t:'lin',terms,c0}); return wires.length-1; };
const mulG = (a,b) => { const out=wires.length; vals.push(mod(vals[a]*vals[b])); wires.push({t:'mul',a,b}); gates.push({a,b,out}); return out; };
const sub  = (a,b) => lin([[a,1n],[b,P-1n]]);
const assert0 = w => outputs.push({wire:w, expect:0n});
const outW    = (w,v) => outputs.push({wire:w, expect:v});

// (x)(x-1)…(x-(k-1)) == 0  ← x ∈ {0..k-1}
function assertSmall(x, k) {
  let acc = lin([[x,1n]]);
  for (let j = 1; j < k; j++) acc = mulG(acc, lin([[x,1n]], P - BigInt(j)));
  assert0(acc);
}

// ============ 回路の構築 ============
// witness: 12桁 (ここでは例として有効番号 147363552120)
const digits = [1,4,7,3,6,3,5,5,2,1,2,0];
const W = [6,5,4,3,2,7,6,5,4,3,2];

const dWires = digits.map(v => inw(BigInt(v)));
digits.forEach((_, i) => assertSmall(dWires[i], 10));   // 桁は 0–9

// 検査用数字
const S = lin(dWires.slice(0,11).map((w,i)=>[w,BigInt(W[i])]));
const Sval = Number(vals[S]);
const r = inw(BigInt(Sval % 11)), q11 = inw(BigInt(Sval / 11 | 0));
assert0(sub(S, lin([[q11,11n],[r,1n]])));                // S = 11q + r
assertSmall(r, 11);                                      // r ∈ {0..10}
const leq1 = inw(BigInt(Sval % 11 <= 1 ? 1 : 0));
assert0(sub(mulG(leq1,leq1), leq1));                     // leq1 ∈ {0,1}
assert0(mulG(leq1, mulG(r, lin([[r,1n]],P-1n))));        // leq1=1 ⇒ r∈{0,1}
const chk = mulG(lin([[leq1,P-1n]],1n), lin([[r,P-1n]],11n)); // (1-leq1)(11-r)
assert0(sub(dWires[11], chk));                           // d[11] == check

// 手 = 桁和 mod 3
const T = lin(dWires.map(w=>[w,1n]));
const Tval = Number(vals[T]);
const h = inw(BigInt(Tval % 3)), u3 = inw(BigInt(Tval / 3 | 0));
assert0(sub(T, lin([[u3,3n],[h,1n]])));
assertSmall(h, 3);
outW(h, BigInt(Tval % 3));                               // 公開出力: 手

// ============ 3者加法シェアで仮想MPC評価 ============
function evalAll(inS, alphas) {
  const sh = [[], [], []];
  for (let w = 0; w < wires.length; w++) {
    const d = wires[w];
    if (d.t === 'in') for (let p = 0; p < 3; p++) sh[p][w] = inS[p][w];
    else if (d.t === 'lin')
      for (let p = 0; p < 3; p++)
        sh[p][w] = mod(d.terms.reduce((s,[j,c])=>s+c*sh[p][j], 0n) + (d.c0 && p===0 ? d.c0 : 0n));
    else
      for (let p = 0; p < 3; p++) {
        const n = (p + 1) % 3;
        sh[p][w] = mod(sh[p][d.a]*sh[p][d.b] + sh[p][d.a]*sh[n][d.b]
                     + sh[n][d.a]*sh[p][d.b] + alphas[w][p]);
      }
  }
  return sh;
}

function shareInputs() {
  const s = [{}, {}, {}];
  for (const w of inputs) {
    const a = rnd(), b = rnd();
    s[0][w] = a; s[1][w] = b; s[2][w] = mod(vals[w] - a - b);
  }
  return s;
}
function shareAlphas() {
  const a = {};
  for (const g of gates) {
    const x = rnd(), y = rnd();
    a[g.out] = [x, y, mod(0n - x - y)]; // Σα = 0
  }
  return a;
}

// view_i = { in: 入力シェア, nxt: 乗算入力線に関する i+1 のシェア,
//            alpha: ゲート乱数, z: 各ゲート出力シェア }
function makeView(i, inS, alphas, sh) {
  const n = (i+1)%3;
  return {
    in: inputs.map(w => inS[i][w].toString()),
    // 乗算ゲートの入力ワイヤの i+1 側シェア(i が受信した値)
    nxt: gates.map(g => sh[n][g.a].toString() + ',' + sh[n][g.b].toString()),
    alpha: gates.map(g => alphas[g.out][i].toString()),
    z: gates.map(g => sh[i][g.out].toString()),
    out: outputs.map(o => sh[i][o.wire].toString()),
  };
}
const viewHash = v => H(JSON.stringify(v));

// ============ 対話型1ラウンド ============
function round(ro, cheat) {
  const inS = shareInputs();
  const alphas = shareAlphas();
  const sh = evalAll(inS, alphas);
  const views = [0,1,2].map(i => makeView(i, inS, alphas, sh));
  if (cheat != null) views[cheat].z[0] = (BigInt(views[cheat].z[0]) + 1n).toString(); // view を改竄
  const c = views.map(viewHash);
  // 出力シェアはパーティごとに別コミット(穴塞ぎ)
  const cout = views.map(v => H(v.out.join('|')));

  const e = Math.floor(Math.random() * 3);               // verifier チャレンジ
  const e1 = (e+1)%3, e2 = (e+2)%3;

  // --- verifier 検算 ---
  const ok = (() => {
    // コミットメント照合
    if (viewHash(views[e]) !== c[e] || viewHash(views[e1]) !== c[e1]) return 'コミット不一致';
    // 開いた両者のワイヤシェアを再計算
    const recE = evalAllPart(e, views, inS), recE1 = evalAllPart(e1, views, inS);
    // view_e の nxt が view_{e+1} の実シェアと一致(受信メッセージ整合)
    for (let gi = 0; gi < gates.length; gi++) {
      const g = gates[gi];
      if (views[e].nxt[gi] !== `${recE1[g.a]},${recE1[g.b]}`) return 'nxt不一致';
    }
    // 開いた両者のゲート出力シェアを照合
    for (let p of [e, e1]) {
      const rec = p === e ? recE : recE1;
      for (let gi = 0; gi < gates.length; gi++)
        if (views[p].z[gi] !== rec[gates[gi].out].toString()) return `ゲート${gi} z不一致`;
    }
    for (let oi = 0; oi < outputs.length; oi++) {
      const o = outputs[oi];
      const y2 = views[e2].out[oi];
      if (H(views[e2].out.join('|')) !== cout[e2]) return '出力コミット不一致';
      const sum = mod(recE[o.wire] + recE1[o.wire] + BigInt(y2));
      if (sum !== o.expect) return `出力不一致(${o.wire})`;
    }
    return true;
  })();
  return { e, ok, c };
}

// パーティ p の全ワイヤシェアを view の中身だけから再評価
function evalAllPart(p, views, inS) {
  const sh = [];
  const n = (p+1)%3;
  const inMap = {}, nxtMap = {};
  inputs.forEach((w,i) => inMap[w] = BigInt(views[p].in[i]));
  gates.forEach((g,gi) => {
    const [a,b] = views[p].nxt[gi].split(',').map(BigInt);
    nxtMap[g.a] = a; nxtMap[g.b] = b;
  });
  for (let w = 0; w < wires.length; w++) {
    const d = wires[w];
    if (d.t === 'in') sh[w] = inMap[w];
    else if (d.t === 'lin')
      sh[w] = mod(d.terms.reduce((s,[j,c])=>s+c*sh[j], 0n) + (d.c0 && p===0 ? d.c0 : 0n));
    else
      sh[w] = mod(sh[d.a]*sh[d.b] + sh[d.a]*nxtMap[d.b]
                + nxtMap[d.a]*sh[d.b] + BigInt(views[p].alpha[gates.findIndex(g=>g.out===w)]));
  }
  return sh;
}

// ============ 実行 ============
const R = 20;
console.log(`回路: ${wires.length} wires, ${gates.length} 乗算ゲート, ${outputs.length} 出力`);
console.log(`検証対象: 桁∈{0..9} / 検査用数字=総務省令算式 / hand=桁和 mod 3 = ${Tval % 3}`);
console.log();
let pass = 0;
for (let i = 0; i < R; i++) {
  const { e, ok } = round(i);
  if (i === 0) console.log(`round 0: コミット c₀,c₁,c₂ → チャレンジ e=${e} → view_e,view_e+1 + 出力シェアを開示 →`, ok);
  if (ok === true) pass++;
  else console.log(`round ${i}: FAIL (${ok})`);
}
console.log();
console.log(`${R}ラウンド中 ${pass} 合格。不正proverの生き残り確率 ≤ (2/3)^${R} ≈ ${Math.pow(2/3, R).toExponential(1)}`);
console.log('構成要素は SHA-256 のみ → 耐量子。信頼する設定なし。');

// ============ 不正検出デモ: 1つのviewを改竄したprover ============
console.log();
console.log('=== 改竄prover(1つのviewのゲート出力を+1)の検出率 ===');
let caught = 0;
const TRIALS = 60;
for (let i = 0; i < TRIALS; i++) {
  const res = round(i, Math.floor(Math.random() * 3));
  if (res.ok !== true) caught++;
}
console.log(`${TRIALS}ラウンド中 ${caught} 回検出(理論値 ≈ ${TRIALS}×2/3 = ${(TRIALS*2/3)|0} 回)`);
