# Contract: 配信台の上書き

## start.gg とのやりとり(`src/infra/startgg/operations.ts`)

### Q2 の拡張(既存の`PoolDetail`クエリ)

- `stream { id }`は既に取得している。`toMatchCard`で`streamId: set.stream ? String(set.stream.id) : null`
  も返す(`isStreamed`は従来どおり)。

### M3(既存): `assignStationToSet(client, setId, stationId)`

- 上書きはこれをそのまま使う。新しい mutation は無い。

## 上書きの処理(`src/features/streamOverride/overrideStream.ts`、新規)

```text
overrideStream({ client | null, poolId, tournamentSlug, card, tableNumber })
  → StreamOverrideResult
```

1. `client`か`tournamentSlug`が無ければ`unavailable`。
2. `fetchStationList`で最新の一覧を取る。失敗したら`unavailable`(「start.ggに
   つながらないため、配信台を外せません」)。
3. `tableNumber`の対戦台が一覧に無ければ`failed`(「start.ggに対戦台 N が見つかりません」)。
4. `fetchPoolDetail(client, poolId)`でそのセットを探し、`status === "COMPLETED"`なら
   `already-completed`(呼び出し側が`runSync()`を走らせる)。取得に失敗したら`unavailable`。
5. `assignStationToSet(client, card.id, stationId)`。失敗したら`failed`(理由つき)。
6. 成功したら、ローカルの最新の対戦カードに
   `{ tableNumber, tableLocalOnly: false, streamOverride: { streamId: card.streamId, overriddenAt } }`
   を保存して`overridden`。

## 同期でのマージ(`src/features/sync/syncRunner.ts`の`mergeMatchCard`)

- どの分岐で返す場合も、最後に次を当てはめる。配信の有無・ID自体は、005 と同じく
  内側のマージの判定に従う(未送信の結果がある間はローカルの値を保つ、005 Edge Cases):

  ```text
  merged.streamOverride = (merged.streamId === null || !merged.isStreamed) ? null : local.streamOverride
  ```

## 画面(`src/features/pool-progress/`)

### `MatchCardEntry.tsx`

- `canEdit`が false でも`canOverrideStream`が true なら、タップ・Enter で確認モーダル
  (`StreamOverrideModal`)を開く。カードの見た目(配信予定バッジ)は変えない。

### `StreamOverrideModal.tsx`(新規)

- 見出し: 「⚠️ 配信台から外して結果を入力しますか?」
- 警告色(`--warn`)の枠・帯で、通常のモーダルと区別できる強い見た目にする
  (`.app-modal.stream-override-modal`)。
- 本文に必ず次のリマインドを出す(spec FR-002):

  ```text
  🚨 プールで試合中である、もしくは、プールで試合が終わったことを必ずこのタイミングで再確認してください。
  ```

  あわせて「配信側で既に進行・結果入力されている可能性があります。配信担当者にも確認して
  ください。」を出す。
- 上書きに使う対戦台の選択欄: 開いたときに一覧を取り(取得中は「対戦台を確認しています…」)、
  research #4 の条件の対戦台(プールの対戦台のうち未登録でないもの)を`TableChips`で並べる(`value`はモーダル内の選択状態。選んでも
  すぐには保存しない)。`onAddTable`には 007 の`addTable`を渡し、結果が`created`/
  `existing`ならその番号を選択状態にする。`pending`なら「start.ggに未登録の対戦台は
  使えません」と出す。
- ボタン: 「外して続ける」(対戦台を選ぶまで無効、処理中は「外しています…」)と
  「キャンセル」。
- 結果:
  - `overridden`: モーダルを閉じ、続けて通常の編集モーダルを開く(spec FR-004)。
  - `already-completed`: 「start.ggで既に結果が入力されています。start.ggの結果を取り込みます。」
    と出して閉じ、`runSync()`。
  - `failed`/`unavailable`: 理由を`role="alert"`で出し、モーダルは開いたまま(ロック維持)。

### `usePoolProgress.ts`

- `overrideStream(matchCardId, tableNumber): Promise<StreamOverrideResult>`を追加。成功時は
  `matchCards`の state も更新する。
