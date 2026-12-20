# Implementation Plan: 対戦台の設定から対戦台を追加する

**Branch**: `007-add-station-from-picker` | **Date**: 2026-12-01 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/007-add-station-from-picker/spec.md`

## Summary

対戦カードの編集画面の対戦台の選択欄と、管理画面の対戦台設定に「対戦台を追加」を
設ける。入力された番号がstart.ggに登録済みならその対戦台をプールに加え、無ければ
start.ggの`upsertStation`で新しく登録してから加える。編集画面からの追加では、
続けてその対戦カードに割り当てる。プールの対戦台が0台でも編集画面に選択欄を出し、
プール開始時の対戦台の登録も編集画面から行えるようにする。

登録は追加を確定した時点でまずその場で試み、start.ggにつながらなければ(電波が
無い等)「未登録の対戦台」としてローカルに記録したうえでプールに加え、定期同期で
登録する(research #3)。未登録の対戦台がある間は、既存の同期不良のスナックバーを
流用して、警告色と ⚠️ の強い注意書きを画面上部に出し続ける(research #7)。
重複登録は、登録の直前に最新の対戦台一覧を取り直して防ぐ(research #4)。対戦
カードへの割り当ての送信は、既存の`assignTable`と同期処理を使い、割り当てた対戦台が
未登録の間だけ送信を保留する。

006(配信台を強制的に外して結果入力する、保留中)の前提となる機能。

## Technical Context

**Language/Version**: TypeScript 5.6(strict mode)。001〜005と同一。

**Primary Dependencies**: 変更なし(React 18 + Vite 5、`idb`、`zod`、
`graphql-request`、`vitest` + `@testing-library/react` + `jsdom`)。新しい
ライブラリは追加しない。

**Storage**: ブラウザIndexedDB。`Pool`に未登録の対戦台の一覧
(`pendingStationNumbers`、既定値`[]`)を1つ足す。既定値つきのため既存データは
そのまま読め、`DB_VERSION`は据え置く(005の`isStreamed`と同じ方針)。

**Testing**: Vitest。`domain/rules`の純粋関数の単体テスト、
`tests/contract/startgg-operations.test.ts`の契約テスト、
`tests/integration/features/`の結合テスト(既存の規約どおり)。

**Target Platform**: タブレット/PCブラウザで動く、バックエンドなしのSPA(変更なし)。

**Project Type**: Single project(変更なし)。

**Performance Goals**: 追加1回につき、start.ggへの問い合わせは最大2回(一覧の
取得+登録)。追加はたまにしか行わない操作のため、性能上の追加の契約は無い。

**Constraints**:
- 対戦台の追加は電波が無くても行える(001 FR-012 の「通信不可が操作を止めない」
  方針に揃える)。start.ggへの登録は、つながっていればその場で、つながらなければ
  定期同期で行う。
- 既存の`fetchStations`・`assignTable`・同期処理(`syncRunner.ts`)の呼び出し方と
  出力形式は変えない。
- start.ggの`upsertStation`の実際の挙動(新規作成の条件・重複時の扱い)は未検証。
  実装前に quickstart.md シナリオ0 で確かめる(research #1)。

**Scale/Scope**: 1プール最大24名程度、1大会の対戦台は100台以下(research #6)。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. 型安全性の徹底 | PASS | 新しい関数・型はすべてstrictなTypeScriptで書き、`any`は使わない。追加の判定結果は判別可能なユニオン型(`kind`)で表す。 |
| II. 境界データの型検証 | PASS | 拡張するクエリ(大会IDの取得)と新しいmutation(`upsertStation`)の応答をzodで検証する(contracts/startgg-upsert-station.md)。入力された番号も、start.ggへ送る前に1以上の整数かを検証する。保存する`Pool.pendingStationNumbers`もzodスキーマに既定値つきで追加する。 |
| III. Lint・Formatterの徹底 | PASS | 既存のBiome設定をそのまま使う。 |
| IV. コンテナによる再現可能な開発環境 | PASS | 新しいツールは不要。 |
| V. pre-commit・GitHub ActionsによるCI | PASS | 既存の仕組みをそのまま使う。 |
| VI. セマンティックバージョニング | PASS | 後方互換な機能追加のため、MINOR相当。 |
| VII. AIエージェントによるコミットの明示的許可 | PASS | 計画・実装のどの段階でも、ユーザーの指示なしにコミットしない。 |

**Post-design re-check(Phase 1 後)**: 変化なし、すべてPASS。start.ggへの新しい
書き込み(対戦台の登録)が増えるが、境界の検証(原則II)で扱える範囲であり、新しい
抽象化層や依存は導入しない。

## Project Structure

### Documentation (this feature)

```text
specs/007-add-station-from-picker/
├── plan.md              # このファイル
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   ├── startgg-upsert-station.md   # start.ggとのやりとり
│   └── ui-add-table.md             # 画面の振る舞い
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks で作成
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── schemas/pool.ts             # 変更: pendingStationNumbers(既定値 [])を追加
│   └── rules/
│       └── stationAddition.ts      # 新規: planStationAddition / suggestNextStationNumber(純粋関数)
├── infra/startgg/
│   └── operations.ts               # 変更: fetchStationList(大会IDつき)・createStation(upsertStation)を追加
├── features/
│   ├── stations/
│   │   └── addStation.ts           # 新規: 一覧取得→判定→必要なら登録(失敗時は未登録として返す)
│   ├── sync/
│   │   ├── syncRunner.ts           # 変更: 未登録の対戦台の登録・未登録の間は割り当ての送信を保留・未反映件数に加算
│   │   ├── useSyncStatus.ts        # 変更: プールの未登録の一覧も読み直す
│   │   └── SyncStatusSnackbar.tsx  # 変更: 未登録の対戦台があれば即座に強い注意書きを出す
│   ├── pool-progress/
│   │   ├── usePoolProgress.ts      # 変更: addTable を追加
│   │   ├── MatchCardEntry.tsx      # 変更: 0台でも選択欄を出す・onAddTable を渡す
│   │   ├── TableChips.tsx          # 変更: 「＋ 追加」と入力欄(onAddTable があるときだけ)・未登録の ⚠️ 印
│   │   └── TableCountSettingPanel.tsx  # 変更: 追加の入力欄(0台の案内時も表示)
│   └── admin/
│       └── TableSettingsPanel.tsx  # 変更: 追加の処理(保存と一覧の取り直し)・選択を外すと未登録からも外す
└── app/global.css                  # 変更: 追加ボタン・入力欄・スナックバーの警告の見た目

tests/
├── unit/domain/rules/stationAddition.test.ts        # 新規
├── unit/features/sync/                               # 追加: 未登録の対戦台の同期
├── contract/startgg-operations.test.ts               # 追加
└── integration/features/
    ├── table-add.test.tsx                            # 新規
    └── admin.test.tsx                                # 追加
```

**Structure Decision**: 既存の層の分け方(`domain/rules`の純粋関数、
`infra/startgg`の通信とスキーマ検証、`features/*`の画面とフック)に沿う。
start.ggへの問い合わせと判定をまとめる`addStation`は、一般モードの編集画面と
管理画面の両方から使うため、どちらにも属さない`features/stations/`に置く。

## Complexity Tracking

該当なし。
