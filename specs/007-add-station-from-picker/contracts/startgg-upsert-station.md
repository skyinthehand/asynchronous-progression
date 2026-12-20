# Contract: start.gg との対戦台のやりとり

対象ファイル: `src/infra/startgg/operations.ts`。原則II(境界データの型検証)に従い、
応答はすべてzodで検証する。契約テストは`tests/contract/startgg-operations.test.ts`に
追加する。

## Q: 対戦台一覧と大会IDの取得(既存クエリの拡張)

```graphql
query TournamentStations($slug: String!, $perPage: Int!) {
  tournament(slug: $slug) {
    id
    stations(perPage: $perPage) {
      nodes { id number }
    }
  }
}
```

- 既存の`fetchStations(client, slug): Promise<StationOption[]>`は戻り値を変えない
  (同期処理・管理画面が使っているため)。
- 追加: `fetchStationList(client, slug): Promise<StationList>`
  (data-model.md)。`tournament`が`null`ならエラー。`tournament.id`が取れなければ
  エラー。`nodes.length === perPage`なら`truncated: true`。
- `number`が`null`のノードは除く(既存と同じ)。

## M5: 対戦台の新規登録

```graphql
mutation UpsertStation($tournamentId: ID!, $number: Int!) {
  upsertStation(tournamentId: $tournamentId, fields: { number: $number }) {
    id
    number
  }
}
```

- `createStation(client, tournamentId, number): Promise<StationOption>`。
- `stationId`は渡さない(新規作成)。`clusterId`も渡さない。
- 応答スキーマ: `upsertStation: { id: ID(string|number→string), number: Int|null }`。
  `upsertStation`が`null`、または`id`が無ければエラー。
- 戻り値の`number`が`null`なら、入力した番号を使う。

## 追加処理の流れ(`addStation`、features層の関数)

```text
addStation({ client | null, tournamentSlug, input, poolTableNumbers })
  → { kind: "invalid" | "already-in-pool", message }
  | { kind: "added", tableNumber, registration: "created" | "existing" | "pending", reason? }
```

1. 入力が`invalid`、またはプールに既にあれば、start.ggに問い合わせずに返す
   (電波が無くても即座に判定)。
2. トークンが無い(`client`がnull)なら`added`(`pending`)。
3. `fetchStationList`で最新の一覧と大会IDを取る。失敗したら`added`(`pending`、
   `reason`に理由)。
4. `truncated`なら`added`(`pending`、「対戦台が多すぎるため確認できません」)。
5. `planStationAddition`で判定。`use-existing`なら`added`(`existing`)。
6. `create`なら`createStation`。成功したら`added`(`created`)、失敗したら
   `added`(`pending`、`reason`に理由)。

呼び出し側は`added`なら`Pool.tableNumbers`に番号を加え、`pending`のときは
`Pool.pendingStationNumbers`にも加えて保存する。対戦カードの編集画面からの場合は
続けて`assignTable`を呼ぶ。`invalid`・`already-in-pool`では何も保存しない
(spec FR-006 / FR-007)。

## 同期での未登録の対戦台の登録(`syncRunner.ts`)

対戦カードの送信より前に行う。

```text
pending = pool.pendingStationNumbers
if pending が空 → 何もしない
list = fetchStationList(client, tournamentSlug)      // 失敗 → pushErrors に加えて終了(pendingは残す)
for number in pending:
  既にあれば → pending から外す
  無ければ → createStation(client, list.tournamentId, Number(number))
              成功 → pending から外す / 失敗 → pushErrors に「対戦台 N: 理由」を加える
pool を保存(pending の更新)。解決した番号の番号→IDも割り当ての送信に使う
```

- `truncated`のときは登録せず、`pushErrors`に加える(research #6)。
- 対戦カードの送信では、`tableNumber`が`pendingStationNumbers`に残っている
  カードの`assignStation`を送らず、`tableLocalOnly: true`のまま残す(エラーに
  しない)。
- 未登録の対戦台の件数は、同期状況の未反映件数(`pendingChangeCount`)にも含める。

## 実機確認後に見直す点(research #1)

- start.gg側が同じ番号の重複を拒否する場合: そのエラーを受けたら一覧を取り直し、
  `use-existing`として扱う。
- `tournamentId`が不要と分かった場合も、指定したままでよい(害が無いため)。
