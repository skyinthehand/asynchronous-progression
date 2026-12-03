# Contract: 呼び出し順と完了時刻

## start.gg からの取得(`src/infra/startgg/operations.ts`)

- `PoolDetail`クエリのセットに`completedAt`を足す。`SetNodeSchema`に
  `completedAt: z.number().nullable().optional()`(UNIX 秒)を足し、`toMatchCard`で
  `completedAt: set.completedAt ? new Date(set.completedAt * 1000).toISOString() : null`を返す。
  既存の fixture(項目なし)は null になる。

## 純粋関数(`src/domain/rules/callOrder.ts`、新規)

- `roundStage(card): number`(research #4)
- `computeCallableAt(card, cardById: Map<string, MatchCard>): number`(data-model.md)

## 候補の計算(`src/domain/rules/nextMatchSuggestion.ts`)

- `compareByPriority`を data-model.md「候補の並び」に置き換える。`computeMatchDistances`は
  使わない。引数・戻り値・対戦台ごとの割り当て方は変えない(呼び出し元の画面は変更なし)。

## 完了時刻の記録

- `usePoolProgress.recordResult`: 結果を新しく確定するとき(確定前のカード)だけ
  `completedAt: new Date().toISOString()`を入れる。修正(既に`COMPLETED`)では元の値を保つ。
- `syncRunner.mergeMatchCard`(外側の包み): `completedAt`は
  `remote.status !== "COMPLETED" && merged.status !== "COMPLETED"` なら null、そうでなければ
  `local?.completedAt ?? remote.completedAt ?? null`。
- `advanceWinner`等で作られるカードのコピーは`completedAt`をそのまま引き継ぐ(既存の展開で
  自然にそうなる)。
