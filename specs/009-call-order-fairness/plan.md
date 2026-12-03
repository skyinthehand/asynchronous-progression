# Implementation Plan: 試合の呼び出し順の見直し

**Branch**: `009-call-order-fairness` | **Date**: 2026-12-03 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/009-call-order-fairness/spec.md`

## Summary

次の対戦の候補の並びを、「プール抜けからの遠さ」から「先着順」(呼べる状態になった時刻が
早い順、同時ならラウンドの対応順、さらに同じなら組合せ図で上)に変える。呼べる状態になった
時刻は、対戦カードに新しく持たせる完了時刻`completedAt`から、出場元の対戦の完了時刻の遅いほう
として導出する。完了時刻は本ツールで結果を確定した時刻、無ければ start.gg のセットの
`completedAt`を使う。候補の対象・離席中の扱い・画面は変えない。

## Technical Context

**Language/Version**: TypeScript 5.6(strict mode)。変更なし。

**Primary Dependencies**: 変更なし。

**Storage**: IndexedDB。`MatchCard`に`completedAt`(既定値 null)を足す。`DB_VERSION`据え置き。

**Testing**: Vitest。`domain/rules`の純粋関数の単体テスト、契約テスト、同期のマージのテスト、
結果入力の結合テスト。

**Target Platform / Project Type**: 変更なし。

**Performance Goals**: 候補の計算は対戦カード数に比例(64人で約126試合)。`computeMatchDistances`の
BFS が不要になる分、今より軽い。

**Constraints**: 候補の対象と離席中の扱いは変えない(spec FR-003)。`computeNextMatchSuggestions`の
引数・戻り値は変えない。

**Scale/Scope**: 1プール最大64人程度。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. 型安全性の徹底 | PASS | 追加の関数・項目はすべて strict な TypeScript。 |
| II. 境界データの型検証 | PASS | start.gg から新しく取る`completedAt`を zod で検証する。保存する`completedAt`も`MatchCardSchema`に既定値つきで追加する。 |
| III. Lint・Formatter | PASS | 既存の Biome。シミュレーション(Python)はビルド・lint の対象外の資料として`specs/`に置く。 |
| IV. コンテナ環境 | PASS | 新しいツールなし(シミュレーションの再現は Python 3 の標準ライブラリのみ)。 |
| V. pre-commit・CI | PASS | 既存の仕組み。 |
| VI. SemVer | PASS | 後方互換な挙動の変更(MINOR 相当)。 |
| VII. コミットの明示的許可 | PASS | 指示なしにコミットしない。 |

**Post-design re-check**: 変化なし、すべて PASS。

## Project Structure

### Documentation (this feature)

```text
specs/009-call-order-fairness/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/call-order.md
├── simulation/            # 比較に使ったシミュレーション(sim.py・table.py)
├── checklists/requirements.md
└── tasks.md               # /speckit-tasks で作成
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── schemas/matchCard.ts            # 変更: completedAt を追加
│   └── rules/
│       ├── callOrder.ts                # 新規: roundStage・computeCallableAt
│       ├── nextMatchSuggestion.ts      # 変更: 並びを先着順に
│       └── matchDistance.ts            # 削除(使っているのは nextMatchSuggestion.ts だけ)
├── infra/startgg/operations.ts         # 変更: completedAt の取得
└── features/
    ├── pool-progress/usePoolProgress.ts  # 変更: 結果確定時に completedAt を入れる
    └── sync/syncRunner.ts                # 変更: マージで completedAt を扱う

tests/
├── unit/domain/rules/callOrder.test.ts            # 新規
├── unit/domain/rules/nextMatchSuggestion.test.ts  # 書き直し
├── contract/startgg-operations.test.ts            # 追加
└── unit/features/sync/                            # 追加
```

**Structure Decision**: 既存の層の分け方に沿う。並びの規則は純粋関数として`domain/rules/`に置く。

## Complexity Tracking

該当なし。
