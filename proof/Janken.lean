/-!
# マイナンバーじゃんけんの形式検証

じゃんけん(手 = 番号 mod 3)と検査用数字(総務省令第85号 第5条)の
数学的性質を Lean 4 で証明する。

証明するもの:
1. 番号の値 mod 3 = 各桁の和 mod 3
   (ZK回路が「桁和 mod 3」だけを計算すればよいことの正当化)
2. じゃんけんの勝敗関数は対称(反転する)
3. 検査用数字は1桁の書き換えを検出できない場合がある(反例を具体的に構成)
4. 重みと桁の差の積は mod 11 で 0 にならない
   (チェックが0でない限り全ての1桁誤りを検出する核心補題)
-/

/-- 12桁の番号(最上位桁から並んだリスト) -/
abbrev Digits := List Nat

/-- 検査用数字の重み(左から n=11..1 として 6,5,4,3,2,7,6,5,4,3,2) -/
def weights : List Nat := [6, 5, 4, 3, 2, 7, 6, 5, 4, 3, 2]

/-- Σ Pn × Qn -/
def weightedSum (d : Digits) : Nat :=
  (d.zip weights).foldl (fun s (p, w) => s + p * w) 0

/-- 検査用数字: Σ mod 11 が 0 か 1 なら 0、さもなくば 11 − (Σ mod 11) -/
def checkDigit (d11 : Digits) : Nat :=
  let r := weightedSum d11 % 11
  if r ≤ 1 then 0 else 11 - r

/-- 有効な番号: 12桁・全桁 0–9・末尾が検査用数字と一致 -/
def isValid (d : Digits) : Prop :=
  d.length = 12 ∧ (∀ x ∈ d, x < 10) ∧ checkDigit (d.take 11) = d[11]!

instance (d : Digits) : Decidable (isValid d) := by
  unfold isValid; infer_instance

/-- 桁リストを十進数として読む -/
def value (d : Digits) : Nat := d.foldl (fun acc x => acc * 10 + x) 0

/-- じゃんけんの手: 番号 mod 3 (0=グー, 1=チョキ, 2=パー の巡回) -/
def handOf (n : Nat) : Nat := n % 3

inductive Result | win | lose | draw deriving DecidableEq, Repr

def Result.opp : Result → Result
  | .win => .lose | .lose => .win | .draw => .draw

/-- a の手から見た結果。(a − b ≡ 1 mod 3 なら a の勝ち) -/
def outcome (a b : Nat) : Result :=
  if a = b then .draw
  else if (a + 3 - b) % 3 = 1 then .win else .lose

/-! ## 1. mod 3 は桁和で決まる -/

theorem value_mod3_aux :
    ∀ (d : Digits) (acc : Nat),
      (d.foldl (fun acc x => acc * 10 + x) acc) % 3 = (acc + d.sum) % 3 := by
  intro d
  induction d with
  | nil => intro acc; simp
  | cons x xs ih =>
    intro acc
    simp only [List.foldl_cons, List.sum_cons]
    rw [ih]
    -- (acc*10 + x + Σxs) ≡ (acc + x + Σxs) [mod 3]  (10 ≡ 1)
    have h : acc * 10 % 3 = acc % 3 := by omega
    omega

/-- 番号そのものの mod 3 は、桁を全部足したものの mod 3 に等しい。
    ZK回路は大きな整数を扱わず桁和だけで手を計算できる。 -/
theorem hand_eq_digit_sum (d : Digits) :
    handOf (value d) = d.sum % 3 := by
  simpa [handOf, value] using value_mod3_aux d 0

/-- じゃんけんの手も同じ性質を持つ(12桁の場合の確認) -/
example : handOf 147363552120 = 39 % 3 := by native_decide

/-! ## 2. 勝敗関数の対称性 -/

/-- 手を入れ替えると結果が反転する(引き分けは引き分けのまま) -/
theorem outcome_symmetric :
    ∀ a < 3, ∀ b < 3, outcome b a = (outcome a b).opp := by decide

/-- 各手はそれぞれ勝ち・負け・あいこの相手を持つ -/
example : outcome 0 2 = .win ∧ outcome 0 1 = .lose ∧ outcome 0 0 = .draw := by decide

/-! ## 3. チェックデジットは1桁誤りを検出できないことがある -/

/-- 実際に「思い浮かんだ」番号 -/
def numA : Digits := [1, 4, 7, 3, 6, 3, 5, 5, 2, 1, 2, 0]

/-- 2桁目だけを 4→6 に変えた番号 -/
def numB : Digits := [1, 6, 7, 3, 6, 3, 5, 5, 2, 1, 2, 0]

/-- 異なる桁の個数 -/
def diffCount (a b : Digits) : Nat :=
  (a.zip b).countP (fun (x, y) => x ≠ y)

/-- 両方とも有効な番号でありながら1桁しか違わない。
    つまり検査用数字はこの1桁誤りを検出できない。
    (Σ が 166→176 と +10 ずれ、mod 11 で 1→0、どちらも検査用数字 0) -/
theorem undetectable_single_typo :
    isValid numA ∧ isValid numB ∧ diffCount numA numB = 1 := by decide

/-! ## 4. 検出の核心補題 -/

/-- 重み(2〜7)と桁の差(1〜9)の積は 11 の倍数にならない。
    11 が素数で両因子が 11 未満だから(を全パターン網羅して確認)。 -/
theorem weight_mul_mod11 :
    ∀ w < 10, ∀ k < 10, (2 ≤ w ∧ w ≤ 7) → 1 ≤ k → w * k % 11 ≠ 0 := by
  decide

/-! したがって、チェックが 0 でない番号は1桁書き換えると必ず検査に引っかかる。
    (書き換えで Σ mod 11 は必ず動くので、検査用数字も必ず変わる)
    検出不能なのはチェックが 0 の番号のうち一部だけ —— 上の反例の通り。 -/

/-! ## じゃんけんプロトコル(commit-reveal)

   1. 各プレイヤーが 番号 d と乱数 nonce を選び、
      C = Poseidon(d₀,…,d₁₁, nonce) を公開(commit)
   2. 双方が公開後、d と nonce を開示(reveal)
      → 相手は C の再計算で否認を防ぐ
   3. ZK版: 開示の代わりに「C にコミットした番号の桁和 mod 3 = h」を
      ZK証明 → 番号自体は秘密のまま手だけ確定できる
      (hand_eq_digit_sum により桁和 mod 3 = 番号 mod 3 が保証される)
-/
