# Data Model: 配信台を強制的に外して結果入力する

保存形式(IndexedDB)は`MatchCard`に項目を2つ足すだけ。どちらも既定値つきで追加する
ため既存データはそのまま読め、`DB_VERSION`は据え置く(005 の`isStreamed`と同じ方針)。

## MatchCard(`src/domain/schemas/matchCard.ts`)

### 追加: `streamId: string | null`(既定値 null)

- start.gg 側でこの対戦に割り当てられている配信のID(`Set.stream.id`)。読み取り専用で、
  同期のたびに start.gg の値で上書きする。
- `isStreamed`(既存)は`streamId !== null`と同じ意味になる。互換のため`isStreamed`は
  残す。

### 追加: `streamOverride: { streamId: string; overriddenAt: string } | null`(既定値 null)

- 本ツールで配信台を上書きした記録(research #2)。ローカル専用で、同期では start.gg の
  値で上書きしない。
- 付くとき: 確認モーダルで、対戦台の`assignStation`が start.gg で成功したとき。
  `streamId`はその時点の`MatchCard.streamId`。
- 消えるとき: 同期で start.gg 側の`streamId`が null になったとき。

### 配信ロックの判定(`src/domain/rules/streamLock.ts`)

```text
isStreamLocked(card) =
  card.isStreamed &&
  !(card.streamOverride !== null && card.streamOverride.streamId === card.streamId)
```

| start.gg の配信 | 上書きの記録 | 判定 |
|---|---|---|
| なし | (同期で消える) | ロックしない |
| あり(ID: A) | なし | ロック(005 どおり) |
| あり(ID: A) | A | ロックしない(対戦台を優先) |
| あり(ID: B) | A | ロック(上書き後に別の配信が付いた) |

`streamBadgeLabel`も、ロックしない場合はバッジを出さない。

### 確認モーダルを出せるか(新規の純粋関数)

```text
canOverrideStream(card, { readOnly, isPreviewMode }) =
  isStreamLocked(card) && (card.status === "NOT_STARTED" || card.status === "CALLED")
  && !readOnly && !isPreviewMode
```

## 上書きの結果(新規、保存しない)

```text
StreamOverrideResult =
  | { kind: "overridden"; tableNumber }                 // 成功。ロック解除
  | { kind: "already-completed" }                        // start.gg側で結果が確定済み。同期で取り込む
  | { kind: "failed"; message }                          // 割り当てに失敗。ロック維持
  | { kind: "unavailable"; message }                     // トークンが無い・一覧が取れない等
```
