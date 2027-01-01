# マイナンバーガチャ

有効な個人番号は全部で 100,000,000,000 通り。すべて収録済みです。

あなたの個人番号はこのサイトに載っています。
あなたのものだけではありませんが。

## 内容

- `index.html` — ガチャサイト。引くたびに総務省令第85号の算式で形式上有効な12桁が出る(レアリティ判定つき)
- `proof/Janken.lean` — Lean 4 による形式検証:
  - `hand_eq_digit_sum`: 番号 mod 3 = 桁和 mod 3
  - `outcome_symmetric`: じゃんけん勝敗関数の対称性
  - `undetectable_single_typo`: 検査用数字が1桁誤りを検出できない反例の具体構成
  - `weight_mul_mod11`: 重み×桁差が mod 11 で 0 にならないこと(有限全探索)
- `zk/` — 否認防止じゃんけんスタック:
  - `contract.js` — 契約締結層。JPKI署名(スタンドインECDSA)で「計算結果が自分の本物の個人番号から正しく計算された」ことを誓約し、契約ハッシュをコミットに紐付ける
  - `zkboo.js` — MPC-in-the-head(ZKBoo系)による**耐量子**ZK証明。SHA-256のみで構成。回路(124乗算ゲート)は「全桁0–9 ∧ 末尾=検査用数字 ∧ hand=桁和mod3」を証明。対話型、信頼する設定なし
  - `oath.js` / `oath_multi.js` — XOR誓いの2者/N者MPCシミュレーション。番号を誰にも見せず `c = ⊕aᵢ` と手だけを公開
  - `janken.circom` — 「コミットした番号の桁和 mod 3 = 手」のGroth16回路(Poseidon + 検査用数字の算式を回路内で再現)※ ペアリングベースにつき**耐量子ではない**オンチェーン向けオプション
  - `MyNumberJanken.sol` + `build/JankenVerifier.sol` — commit-reveal + ZK のオンチェーンゲーム

## プロトコルの層構成

| 層 | 技術 | 担保すること | 耐量子 |
|----|------|------------|--------|
| 契約・身元 | JPKI署名(実機)/ECDSA(デモ) | 法的な否認防止 | ✗(政府側) |
| コミット | Poseidon(番号, nonce, contractHash) | 手の後出し変更防止 | ○(ハッシュ) |
| 手の証明 | ZKBoo / SHA-256 | 「本物の番号由来の正しい手」 | ◎ |
| 番号の秘匿 | 加法シェア + XOR誓い | 誰にも番号を見せない | ◎(情報理論的) |
| (参考) オンチェーン | Groth16 on BN128 | 検証の一般化 | ✗ |

## 動かし方

```bash
# ガチャ
open index.html  # or python3 -m http.server

# Lean証明
lean proof/Janken.lean

# MPCデモ(XOR誓い)
node zk/oath.js
node zk/oath_multi.js

# 契約締結デモ
node zk/contract.js

# 耐量子ZK証明デモ(依存なし・標準cryptoのみ)
node zk/zkboo.js

# circom回路のコンパイル・証明生成(要 npm install: cd zk && npm i)
cd zk && circom janken.circom --r1cs --wasm -l node_modules/circomlib/circuits -o build/
```

※ 表示される番号はすべてランダム生成です。個人とは一切紐付いていません。
※ ただしチェックデジットは公式算式で有効です。実在の個人番号と偶然一致する確率は1回あたり約0.124%。
※ 提供してはいけない番号を、提供する必要がない形ですべて提供します。
