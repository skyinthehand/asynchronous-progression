# Implementation Plan: 複数端末の初期設定をかんたんにする

**Branch**: `008-multi-device-setup` | **Date**: 2026-12-03 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/008-multi-device-setup/spec.md`

## Summary

設定済みの端末の管理画面「01 初期化」から、トークンと大会・イベント・フェーズを載せた
URL を作り、QR コードとリンク(期限の説明文つき)で他の端末へ渡す。URL のフラグメント
(`#setup=`)に載せるため、トークンは提供元のサーバーに送られない。受け取った端末は起動時に
それを読み取り、すぐ URL から消し、検証・期限の判定をしてから、既存の
`TournamentDrillDown`で受け取った大会・イベント・フェーズのプール一覧を出す。プールを選ぶと
通常の初期設定と同じ保存・1回目の同期を行う。有効期限は10分で、共有の画面に期限の時刻と
残り時間を出し続ける。

## Technical Context

**Language/Version**: TypeScript 5.6(strict mode)。変更なし。

**Primary Dependencies**: 既存(React 18 + Vite 5、`idb`、`zod`、`graphql-request`、`vitest` +
Testing Library)に、QR コードの生成用に`qrcode-generator`(MIT、依存なし、型定義同梱)を追加する
(research #3)。

**Storage**: 変更なし。受け取った設定はプールを選ぶまでメモリにだけ持ち、選んだら既存の
`startggConfig`に保存する。

**Testing**: Vitest(単体・結合)。既存の規約どおり。期限の判定は`now`を引数に取る純粋関数で
テストし、画面のテストではタイマーを進める。

**Target Platform**: タブレット/PC ブラウザの SPA(GitHub Pages)。受け取る端末は標準の
カメラアプリで QR の URL を開ける。

**Project Type**: Single project。

**Performance Goals**: 特になし(共有・受け取りは端末の準備のときに1回ずつ)。

**Constraints**:
- トークンを URL のクエリ・サーバーに載せない(spec FR-010、research #1)。
- 受け取ったらすぐにアドレスバー・履歴からトークンを消す。
- 有効期限は内容に埋め込み受け取る側の時計で判定する(改ざん・時計のずれは防がない、
  research #2)。

**Scale/Scope**: 1大会あたり数十台の端末。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. 型安全性の徹底 | PASS | 新しい型・関数はすべて strict な TypeScript。受け取りの判定は判別可能なユニオン型。 |
| II. 境界データの型検証 | PASS | URL から読み取る内容(外部入力)を zod スキーマ`SetupShareSchema`で検証する。作る側も同じスキーマで検証する(単一のソース)。 |
| III. Lint・Formatter | PASS | 既存の Biome 設定。 |
| IV. コンテナ環境 | PASS | npm の依存を1つ足すだけで、開発環境の設定は変わらない(`npm install`で入る)。 |
| V. pre-commit・CI | PASS | 既存の仕組み。 |
| VI. SemVer | PASS | 後方互換な機能追加(MINOR 相当)。 |
| VII. コミットの明示的許可 | PASS | 指示なしにコミットしない。 |

**Post-design re-check**: 変化なし、すべて PASS。

## Project Structure

### Documentation (this feature)

```text
specs/008-multi-device-setup/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/setup-share.md
├── checklists/requirements.md
└── tasks.md            # /speckit-tasks で作成
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── schemas/setupShare.ts          # 新規: SetupShareSchema(zod)
│   └── rules/setupShare.ts            # 新規: create / encode / buildUrl / buildShareText / parse
├── features/admin/
│   ├── SetupShareModal.tsx            # 新規: QR・期限の帯・リンクのコピー
│   ├── SetupReceiveScreen.tsx         # 新規: 受け取り(上書き確認・プール選択)
│   ├── completeInitialSetup.ts        # 新規: InitLogin から切り出す保存・初回同期
│   ├── InitLogin.tsx                  # 変更: 共通関数を使う・「他の端末に設定を渡す」ボタン
│   └── TournamentDrillDown.tsx        # 変更: initialSelection の props
├── app/App.tsx                        # 変更: 起動時に #setup= を読み、受け取りの画面を出す
└── app/global.css                     # 変更: 共有の画面・期限の帯・受け取りの画面

tests/
├── unit/domain/rules/setupShare.test.ts           # 新規
└── integration/features/setup-share.test.tsx      # 新規

package.json                            # 変更: qrcode-generator を追加
docs/usage.md                           # 変更: 2台目以降の初期設定の手順
```

**Structure Decision**: 既存の層の分け方に沿う。共有・受け取りは管理画面の機能として
`features/admin/`に置き、URL の内容の扱いは通信も保存もしない純粋関数として`domain/rules/`に
置く。

## Complexity Tracking

該当なし。
