# Data Model: 対戦台の設定から対戦台を追加する

保存形式(IndexedDB)は、`Pool`に項目を1つ足すだけ。既定値つきで追加するため、
既存のデータはそのまま読める。`DB_VERSION`は据え置く。

## 追加するデータ

### Pool.pendingStationNumbers(`src/domain/schemas/pool.ts`、新規)

```text
pendingStationNumbers: string[]   // z.array(z.string().min(1)).default([])
```

- プールの対戦台(`tableNumbers`)のうち、まだstart.ggに登録できていない番号。
  常に`tableNumbers`の部分集合。
- 加わるとき: 対戦台の追加で、その場でのstart.ggへの登録(または一覧の取得)に
  失敗したとき(research #3)。
- 外れるとき: 同期でstart.ggに登録できた・同じ番号が既にあったとき。管理画面で
  その対戦台をプールの選択から外したときも一緒に外す(start.ggには登録しない)。
- 1件以上ある間は、強い注意書きを出し続ける(research #7)。

## 既存のデータ(変更なし)

### Pool.tableNumbers(`src/domain/schemas/pool.ts`)

- そのプールで使う対戦台の番号の一覧(`string[]`)。
- 本featureでは、管理画面の選択に加えて「対戦台を追加」でも番号が末尾に加わる。
  形式は既存と同じ(start.ggの`Stations.number`を文字列にしたもの)。

### MatchCard.tableNumber / tableLocalOnly

- 追加した対戦台を対戦カードに割り当てるときは、既存の`assignTable`をそのまま
  使う。`tableLocalOnly: true`になり、次の同期で`assignStation`が送られる。
- 割り当てた対戦台が`pendingStationNumbers`にある間は、同期は`assignStation`を
  送らずに`tableLocalOnly: true`のまま残す(エラーにもしない)。

## 新しく扱う、保存しない値

### StationOption(`src/infra/startgg/operations.ts`、既存の型)

```text
StationOption { stationId: string; number: string }
```

### StationList(新規、取得結果を表す型)

```text
StationList {
  tournamentId: string        // upsertStationに渡す大会のID
  stations: StationOption[]   // 最新の対戦台一覧
  truncated: boolean          // 取得件数が1ページの上限に達したか(research #6)
}
```

### StationAdditionPlan(新規、domain/rules の純粋関数の結果)

入力: 入力された番号(文字列)、最新の対戦台一覧、プールの対戦台。

| kind | 条件 | その後の処理 |
|---|---|---|
| `invalid` | 1以上の整数でない(空欄・0以下・小数・文字) | 追加しない。理由を表示 |
| `already-in-pool` | プールの対戦台に既にある | 追加しない。「既にあります」と表示 |
| `use-existing` | start.ggに登録済み・プールには無い | 登録せず、プールに加える |
| `create` | start.ggに無い | start.ggに登録してから、プールに加える(失敗したら未登録として加える) |

- 一覧を取れないときは`invalid`と`already-in-pool`だけを判定し、どちらでもなければ
  未登録として加える。

- 判定順は上の表の順(`invalid` → `already-in-pool` → `use-existing` → `create`)。
- 番号は整数に正規化して比べる(例: 入力`"03"`と登録済み`"3"`は同じ対戦台)。
  プールに加える番号は、`use-existing`ならstart.ggの番号の文字列、`create`なら
  正規化した整数の文字列とする。

### 番号の初期値

- 最新の対戦台一覧の番号のうち、整数として読めるものの最大値+1。無ければ1。
- 一覧を取れないときは、最後に取得できた一覧(メモリ上のみ)、それも無ければ
  `Pool.tableNumbers`で同じ計算をする。

### 未登録の対戦台の状態遷移

```text
(入力) ──その場で登録できた/既にあった──▶ tableNumbers に追加(登録済み)
   │
   └──つながらない・失敗──▶ tableNumbers と pendingStationNumbers に追加(未登録)
                                 │
                                 ├─同期で登録できた/既にあった─▶ pending から外す(登録済み)
                                 ├─同期で失敗─▶ そのまま(次の同期で再試行)
                                 └─管理画面で選択から外した─▶ 両方から外す
```
