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
  - `janken.circom` — 「コミットした番号の桁和 mod 3 = 手」のGroth16回路(Poseidon + 検査用数字の算式を回路内で再現)
  - `MyNumberJanken.sol` + `build/JankenVerifier.sol` — commit-reveal + ZK のオンチェーンゲーム
  - `oath.js` / `oath_multi.js` — XOR誓いの2者/N者MPCシミュレーション。番号を誰にも見せず `c = ⊕aᵢ` と手だけを公開
  - `contract.js` — 契約締結層。JPKI署名(スタンドインECDSA)で「カードで計算した結果のみ提出する」契約を結び、契約ハッシュをコミットに紐付ける

## 動かし方

```bash
# ガチャ
open index.html  # or python3 -m http.server

# Lean証明
lean proof/Janken.lean

# MPCデモ
node zk/oath.js
node zk/oath_multi.js
```

※ 表示される番号はすべてランダム生成です。個人とは一切紐付いていません。
※ ただしチェックデジットは公式算式で有効です。実在の個人番号と偶然一致する確率は1回あたり約0.124%。
※ 提供してはいけない番号を、提供する必要がない形ですべて提供します。
