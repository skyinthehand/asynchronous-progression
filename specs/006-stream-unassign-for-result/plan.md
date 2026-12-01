# Implementation Plan: 配信台を強制的に外して結果入力する

**Branch**: `006-stream-unassign-for-result` | **Date**: 2026-12-01 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/006-stream-unassign-for-result/spec.md`

## Summary

配信予定(未着手・呼び出し中)で配信ロックされた対戦カードをタップしたとき、強い警告の
確認モーダルを出し、プールの対戦台を選んで「外して続ける」と、その場で
start.gg の`assignStation`でその対戦台を割り当てて配信台を上書きする。成功したら
対戦カードに「上書きの記録」(上書きしたときの配信のID)を残し、配信ロックの判定を
「配信があり、かつ上書きの記録の配信と一致しないとき」に変えることで、以後は対戦台を
優先した通常の対戦として扱う。上書き後に別の配信が付けば再びロックされる。

配信台と対戦台はセットにそれぞれ別個に設定されるもので、上書きは配信台で進める予定
だった対戦を対戦台での進行に切り替えるもの(spec Clarifications)。start.ggに配信台を
外す API が無いことへの対応であり(research #1)、`assignStation`で start.gg 上の配信が
実際に外れるかに関わらず同じ仕組みで動く(research #2)。

## Technical Context

**Language/Version**: TypeScript 5.6(strict mode)。変更なし。

**Primary Dependencies**: 変更なし(React 18 + Vite 5、`idb`、`zod`、`graphql-request`、
`vitest` + Testing Library)。

**Storage**: IndexedDB。`MatchCard`に`streamId`(既定 null)と`streamOverride`(既定
null)を足す。既定値つきのため`DB_VERSION`は据え置く。

**Testing**: Vitest(単体・契約・結合)。既存の規約どおり。

**Target Platform / Project Type**: 変更なし(タブレット/PC ブラウザの SPA、Single project)。

**Performance Goals**: 上書き1回につき start.gg への問い合わせは3回(対戦台一覧・
プールの最新状態・割り当て)。たまにしか行わない操作のため追加の契約は無い。

**Constraints**:
- 上書きはオンライン必須(start.gg で成功を確かめてからロックを解除する、spec FR-004/005)。
- 005 の配信ロックの他の要件(バッジ・次戦候補からの除外・同期失敗時の状態維持)は、
  上書きしていない対戦では変えない。
- `assignStation`で start.gg 上の配信が外れるかは未検証(quickstart シナリオ0)。

**Scale/Scope**: 変更なし。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. 型安全性の徹底 | PASS | 追加する型・関数はすべて strict な TypeScript。上書きの結果は判別可能なユニオン型。 |
| II. 境界データの型検証 | PASS | 追加で使う`streamId`(既に取得している`Set.stream.id`)は zod スキーマで検証する。保存する`streamId`/`streamOverride`も`MatchCardSchema`に既定値つきで追加する。 |
| III. Lint・Formatter | PASS | 既存の Biome 設定。 |
| IV. コンテナ環境 | PASS | 新しいツールなし。 |
| V. pre-commit・CI | PASS | 既存の仕組み。 |
| VI. SemVer | PASS | 後方互換な機能追加(MINOR 相当)。 |
| VII. コミットの明示的許可 | PASS | 指示なしにコミットしない。 |

**Post-design re-check**: 変化なし、すべて PASS。

## Project Structure

### Documentation (this feature)

```text
specs/006-stream-unassign-for-result/
├── plan.md
├── research.md            # #1(API 調査と方針)、#2〜#6(計画の決定)
├── data-model.md
├── quickstart.md
├── contracts/
│   └── stream-override.md
├── checklists/requirements.md
└── tasks.md               # /speckit-tasks で作成
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── schemas/matchCard.ts            # 変更: streamId・streamOverride を追加
│   └── rules/streamLock.ts             # 変更: 上書きを考慮した isStreamLocked・canOverrideStream
├── infra/startgg/operations.ts         # 変更: streamId を MatchCard に含める
├── features/
│   ├── streamOverride/
│   │   └── overrideStream.ts           # 新規: 一覧確認→最新状態確認→assignStation→保存
│   ├── sync/syncRunner.ts              # 変更: mergeMatchCard で streamId・streamOverride を扱う
│   ├── pool-progress/
│   │   ├── StreamOverrideModal.tsx     # 新規: 強い警告の確認モーダル
│   │   ├── MatchCardEntry.tsx          # 変更: 配信予定のロック時にモーダルを開く
│   │   └── usePoolProgress.ts          # 変更: overrideStream を追加
└── app/global.css                      # 変更: 確認モーダルの警告の見た目

tests/
├── unit/domain/rules/streamLock.test.ts                 # 追加
├── unit/features/streamOverride/overrideStream.test.ts  # 新規
├── contract/startgg-operations.test.ts                  # 追加
└── integration/features/
    ├── stream-override.test.tsx                         # 新規
    └── stream-lock.test.tsx                             # 既存(変わらず通ること)
```

**Structure Decision**: 既存の層の分け方に沿う。上書きの処理は start.gg への問い合わせと
保存をまとめるため、007 の`features/stations/`と同じ形で`features/streamOverride/`に置く。

## Complexity Tracking

該当なし。
