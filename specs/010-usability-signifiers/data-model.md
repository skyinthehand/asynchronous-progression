# Data Model: 操作方法が自然に分かる画面にする

すべて既定値つきで追加するため、既存データはそのまま読める。`DB_VERSION`は据え置く。

## Pool(`src/domain/schemas/pool.ts`)

| 項目 | 型(既定値) | 用途 |
|---|---|---|
| `noticeExplainedAt` | ISO 文字列 \| null(null) | 注意事項を選手に説明し終えた時刻(段階の判定、research #1) |
| `progressStartedAt` | ISO 文字列 \| null(null) | 点呼・説明をとばして進行を始めた時刻 |
| `acknowledgedFinalMatchIds` | string[]([]) | 最終マッチ後説明のポップアップを確認した対戦 |

## Notice(`src/domain/schemas/notice.ts`)— 大会の進行設定

| 項目 | 型(既定値) | 用途 |
|---|---|---|
| `body` | string | 進行ルール(既存) |
| `winnersFinalMessage` | string("") | 予選勝者側最終マッチ後説明 |
| `losersFinalMessage` | string("") | 予選敗者側最終マッチ後説明 |
| `lastSyncedAt` | ISO 文字列 \| null | 最後に保存した時刻として使う(既存) |

## SetupShare(`src/domain/schemas/setupShare.ts`)

任意の項目を追加: `rules?: string`、`winnersFinalMessage?: string`、`losersFinalMessage?: string`。

## 導出する値(純粋関数)

- `poolStage(pool, entrants, matchCards): "ROLL_CALL" | "BRIEFING" | "PROGRESS"`(research #1)
- `finalMatchSide(card, matchCards): "WINNERS" | "LOSERS" | null`(research #4)
