namespace Spec

/-! # プログラム仕様集(Lean 4)
    実装は書かず、すべて `sorry` で埋めた仕様のみのファイル。 -/

/- ========================================================================
   仕様 1: リスト操作 — 整列
   ======================================================================== -/

/-- 自然数のリストを昇順に整列する。 -/
def sort (xs : List Nat) : List Nat := sorry

theorem sort_length (xs : List Nat) :
    (sort xs).length = xs.length := sorry

theorem sort_sorted (xs : List Nat) :
    (sort xs).Pairwise (· ≤ ·) := sorry

theorem sort_perm (xs : List Nat) :
    (sort xs).Perm xs := sorry

/- ========================================================================
   仕様 2: 数値計算 — 最大公約数
   ======================================================================== -/

/-- 2 つの自然数の最大公約数を計算する。 -/
def gcd (a b : Nat) : Nat := sorry

theorem gcd_dvd_left (a b : Nat) : gcd a b ∣ a := sorry

theorem gcd_dvd_right (a b : Nat) : gcd a b ∣ b := sorry

theorem gcd_greatest (a b d : Nat) (ha : d ∣ a) (hb : d ∣ b) :
    d ∣ gcd a b := sorry

/- ========================================================================
   仕様 3: 探索 — 二分探索
   ======================================================================== -/

/-- 昇順に整列されたリストから target を二分探索し、
    見つかればその添字を、なければ none を返す。 -/
def binarySearch (xs : List Nat) (target : Nat) : Option Nat := sorry

theorem binarySearch_found (xs : List Nat) (target : Nat) (i : Nat)
    (h : binarySearch xs target = some i) :
    xs[i]? = some target := sorry

theorem binarySearch_not_found (xs : List Nat) (target : Nat)
    (h : binarySearch xs target = none) :
    target ∉ xs := sorry

/- ========================================================================
   仕様 4: 代数的データ型 — 二分木
   ======================================================================== -/

/-- 各ノードに値を持つ二分木。 -/
inductive Tree (α : Type) where
  | leaf : Tree α
  | node : Tree α → α → Tree α → Tree α

/-- 二分木に含まれるノード数を数える。 -/
def Tree.size {α : Type} (t : Tree α) : Nat := sorry

/-- 二分木の左右の部分木を再帰的に入れ替える(鏡像)。 -/
def Tree.mirror {α : Type} (t : Tree α) : Tree α := sorry

theorem Tree.size_leaf {α : Type} :
    (Tree.leaf : Tree α).size = 0 := sorry

theorem Tree.size_mirror {α : Type} (t : Tree α) :
    (Tree.mirror t).size = t.size := sorry

theorem Tree.mirror_mirror {α : Type} (t : Tree α) :
    Tree.mirror (Tree.mirror t) = t := sorry

/- ========================================================================
   仕様 5: 文字列処理 — 回文判定
   ======================================================================== -/

/-- 文字列が回文(前から読んでも後ろから読んでも同じ)かを判定する。 -/
def isPalindrome (s : String) : Bool := sorry

theorem isPalindrome_empty :
    isPalindrome "" = true := sorry

theorem isPalindrome_iff (s : String) :
    isPalindrome s = true ↔ s.toList = s.toList.reverse := sorry

end Spec
