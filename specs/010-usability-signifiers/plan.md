# Implementation Plan: 操作方法が自然に分かる画面にする

**Branch**: `010-usability-signifiers` | **Date**: 2026-12-04 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/010-usability-signifiers/spec.md`

## Summary

説明書を読まずに使えるよう、画面そのものに手がかりを持たせる。プールの画面の上部に段階の帯
(① 点呼 → ② 注意事項の説明 → ③ 進行)を出し、今やることと開くボタンを示す(今のオンボーディングの
モーダルを置き換える)。結果入力はスコアの選択のままにし、start.gg にはスコアだけを
送る(#5、2026-12-19 に変更)。進行ルールと「予選勝者側/敗者側最終マッチ後説明」は管理画面で記入でき、
Rules読込で start.gg のイベントの Rules を取り込める(#3)。最後の対戦を確定したら説明をポップアップで
出す(#2)。これらは設定の共有で他の端末へ渡す。ブラケットは小さな2段のカードにして上下のスクロールを
半分以下にする(#7)。

## Technical Context

**Language/Version**: TypeScript 5.6(strict mode)。変更なし。

**Primary Dependencies**: 変更なし(QR は 008 で入れた`qrcode-generator`)。

**Storage**: IndexedDB。`Pool`・`Notice`に既定値つきの項目を追加(data-model.md)。
`DB_VERSION`据え置き。

**Testing**: Vitest(単体・契約・結合)。

**Target Platform / Project Type**: 変更なし(タブレット/PC ブラウザの SPA)。

**Performance Goals**: 特になし。

**Constraints**:
- 進行ルールを start.gg から自動で取り込むのをやめる(spec FR-010c)。既存の端末の取り込み済みの内容は残す。
- 結果の送信はスコアと勝者だけ(W・DQ はスコアなし)。
- 案内は強制しない(spec FR-002)。

**Scale/Scope**: 画面の作り直しを含む大きめの変更(段階の帯、管理画面、ブラケットのカード)。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. 型安全性の徹底 | PASS | 追加の型・関数はすべて strict な TypeScript。段階は判別可能なユニオン型。 |
| II. 境界データの型検証 | PASS | start.gg から新しく取る`slotIndex`、設定の共有の任意項目、保存する新しい項目を zod で検証する。 |
| III. Lint・Formatter | PASS | 既存の Biome。 |
| IV. コンテナ環境 | PASS | 新しいツールなし。 |
| V. pre-commit・CI | PASS | 既存の仕組み。 |
| VI. SemVer | PASS | 操作が変わるが、データは後方互換(MINOR 相当)。 |
| VII. コミットの明示的許可 | PASS | 指示なしにコミットしない。 |

**Post-design re-check**: 変化なし、すべて PASS。

## Project Structure

### Documentation (this feature)

```text
specs/010-usability-signifiers/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/ui.md
├── checklists/requirements.md
└── tasks.md               # /speckit-tasks で作成
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── schemas/{pool,notice,setupShare}.ts   # 変更: 項目の追加
│   └── rules/
│       ├── poolStage.ts               # 新規: 段階の判定
│       └── finalMatch.ts              # 新規: 最後の対戦の判定
├── infra/startgg/operations.ts        # 変更: スコアだけの送信、slotIndex の順に並べる
├── features/
│   ├── pool-progress/
│   │   ├── PoolStageGuide.tsx         # 新規: 段階の帯
│   │   ├── FinalMatchNoticeModal.tsx  # 新規: 最終マッチ後のポップアップ
│   │   ├── PoolProgressScreen.tsx     # 変更: 帯の表示、オンボーディングのモーダルをやめる
│   │   ├── usePoolProgress.ts         # 変更: ポップアップ、段階の記録
│   │   ├── BracketBoard.tsx / MatchCardEntry.tsx  # 変更: 小さなカード・理由の印
│   ├── admin/
│   │   ├── NoticeAdminPanel.tsx       # 作り直し: 進行ルール・案内文の記入、Rules読込
│   │   ├── SetupShareModal.tsx / SetupReceiveScreen.tsx  # 変更: 進行ルール・説明の受け渡し
│   ├── notice/{noticeSync,useNotice,NoticeGate}.ts(x)  # 変更: 自動取り込みをやめる、空の案内
│   └── sync/syncRunner.ts             # 変更: syncNotice を呼ばない
└── app/global.css                     # 変更: 帯・カード・手がかりの見た目
```

**Structure Decision**: 既存の層の分け方に沿う。判定は`domain/rules`の純粋関数、画面は
`features/*`。

## Complexity Tracking

該当なし。
