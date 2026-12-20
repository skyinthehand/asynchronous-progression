---

description: "Task list for 007-add-station-from-picker"
---

# Tasks: 対戦台の設定から対戦台を追加する

**Input**: Design documents from `/specs/007-add-station-from-picker/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md,
contracts/startgg-upsert-station.md, contracts/ui-add-table.md, quickstart.md

**Tests**: 001〜005の規約(`domain/rules`の純粋関数は`tests/unit/domain/rules/`、
同期処理は`tests/unit/features/sync/`、start.gg APIのマッピングは`tests/contract/`、
画面を含む挙動は`tests/integration/features/`)に従い、テストタスクを含める。

**Organization**: spec.md のユーザーストーリー(US1: P1、US2: P2、US3: P3)ごとに
まとめる。電波が無いときの追加・未登録の対戦台の同期・注意書き(FR-007〜FR-007b)は
US1 のシナリオ5・6に含まれるため US1 に置く。

> **2026-12-01 実装メモ**(`/speckit-implement`):
>
> - T001(start.gg の実機確認)と T029(画面での手動確認)は、start.gg への書き込みの
>   承認が無いため未実施。`upsertStation`の挙動は contracts の前提のまま実装した。
> - T015: 編集画面への受け渡しは、一覧・組合せ図の各層に props を通す代わりに
>   `TableAdditionContext`(src/features/pool-progress/TableAdditionContext.tsx)で
>   行った。PoolProgressScreen が組合せ図タブにだけ提供し、次戦候補モーダルには
>   提供しない。
> - T018: `useSyncStatus`の戻り値は変えず(GeneralModeScreen も使っているため)、
>   未登録の一覧は別のフック`usePendingStationNumbers`で読む。すぐに読み直す仕組みは
>   src/features/sync/syncStatusRefresh.ts に分け、追加の直後と同期の終了時に呼ぶ。
> - T024: 管理画面のテストは admin.test.tsx ではなく、TableSettingsPanel を直接
>   描画する tests/integration/features/table-settings-add.test.tsx(新規)に書いた。
> - T026: 追加の成功後の一覧の取り直しで画面が「取得中」に切り替わり、追加の結果の
>   通知が消える不具合をテストで見つけたため、取り直しの間も一覧を表示したままにした。
> - 既存の tests/integration/features/score-entry-modal.test.tsx の「プールの対戦台が
>   0台なら選択欄を出さない」テストは、FR-008 で意図して挙動を変えたため、選択欄に
>   「未設定」と「＋ 追加」だけが出ることを確かめる内容に改めた。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別ファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1, US2, US3)
- 各タスクにファイルパスを書く

## Path Conventions

Single project 構成(plan.md の Project Structure どおり):

- `src/domain/schemas/`, `src/domain/rules/` — 型定義・純粋関数
- `src/infra/startgg/` — start.gg GraphQL 連携
- `src/features/stations/`, `src/features/pool-progress/`, `src/features/sync/`,
  `src/features/admin/` — 処理・画面
- `src/app/global.css` — 共通スタイル

---

## Phase 1: Setup

**Purpose**: start.gg の`upsertStation`の実際の挙動を確かめる(research #1 の未検証
事項)。新しい依存の追加は無い。

- [ ] T001 **ユーザーの承認を得てから**、quickstart.md シナリオ0 をテスト大会
  (jak test tournament)で行い、`upsertStation`(`stationId`なし)で新規作成になるか・
  `tournamentId`が必要か・同じ番号での2回目の結果(拒否/重複/既存が返る)・作った
  対戦台に配信が付かないことを記録する。結果を
  specs/007-add-station-from-picker/research.md #1 と
  specs/007-add-station-from-picker/contracts/startgg-upsert-station.md の
  「実機確認後に見直す点」に反映し、確認用の対戦台は start.gg の管理画面で削除して
  もらうようユーザーに伝える。承認が得られない場合はスキップし、contracts の前提の
  まま進める(T006 の重複時の扱いは「一覧で事前確認」のみ)。

---

## Phase 2: Foundational(すべてのユーザーストーリーの前提)

**Purpose**: 保存形式・判定の純粋関数・start.gg とのやりとり・追加処理の本体を
用意する。US1〜US3 のすべてがこれを使う。

**⚠️ CRITICAL**: このフェーズが終わるまで、ユーザーストーリーの作業を始めない。

### Tests(Foundational)

- [X] T002 [P] `planStationAddition`と`suggestNextStationNumber`の単体テストを
  tests/unit/domain/rules/stationAddition.test.ts に書く。data-model.md の判定表
  (`invalid`: 空欄・`"0"`・`"-1"`・`"1.5"`・`"abc"`/`already-in-pool`/
  `use-existing`/`create`)、判定順、番号の正規化(`"03"`と`"3"`は同じ)、
  `use-existing`は start.gg の番号の文字列・`create`は正規化した文字列を返すこと、
  一覧が`null`(取れない)ときは`invalid`/`already-in-pool`以外を`unknown`
  (未登録として加える)にすること、初期値が「整数として読める最大値+1、無ければ1、
  読めない番号は無視」になることを確かめる。
- [X] T003 [P] tests/contract/startgg-operations.test.ts に、`fetchStationList`
  (大会IDと一覧を返す・`number: null`を除く・件数が`perPage`に達したら
  `truncated: true`・`tournament: null`や`id`欠落でエラー)と`createStation`
  (送る変数が`{ tournamentId, number }`の整数であること・応答の`id`を文字列に
  変換・`number: null`なら入力値を使う・`upsertStation: null`でエラー)の契約テストを
  追加する。既存の`fetchStations`のテストが変わらず通ることも確かめる。
- [X] T004 [P] `addStation`の単体テストを tests/unit/features/stations/addStation.test.ts
  (新規)に書く。contracts/startgg-upsert-station.md「追加処理の流れ」の1〜6それぞれ
  (`invalid`/`already-in-pool`は start.gg に問い合わせない・`client`がnullなら
  `pending`・一覧取得の失敗で`pending`と`reason`・`truncated`で`pending`・
  `existing`・`created`・登録失敗で`pending`と`reason`)を、start.gg 呼び出しを
  モックして確かめる。

### Implementation(Foundational)

- [X] T005 [P] src/domain/schemas/pool.ts に
  `pendingStationNumbers: z.array(z.string().min(1)).default([])`を追加する
  (data-model.md)。src/features/admin/poolBootstrap.ts でプールを作り直すときに、
  既存の`pendingStationNumbers`を`tableNumbers`と同様に引き継ぐ。
- [X] T006 [P] src/domain/rules/stationAddition.ts(新規)に、
  `parseStationNumber(input): number | null`(1以上の整数のみ)、
  `suggestNextStationNumber(numbers: string[]): string`、
  `planStationAddition({ input, stations: StationOption[] | null, poolTableNumbers })`
  を実装する。戻り値は`kind`で判別するユニオン型(`invalid`(message)/
  `already-in-pool`(message)/`use-existing`(tableNumber, stationId)/
  `create`(tableNumber, number)/`unknown`(tableNumber))とする。T002 を通す。
- [X] T007 [P] src/infra/startgg/operations.ts の`TOURNAMENT_STATIONS_QUERY`に
  `tournament { id }`を加え、`TournamentStationsResponseSchema`で`id`を検証する。
  `fetchStations`の戻り値は変えずに、`StationList`型(`tournamentId`, `stations`,
  `truncated`)を返す`fetchStationList(client, slug)`を追加する(`fetchStations`は
  これを使って`stations`だけ返す形にしてよい)。続けて`UPSERT_STATION_MUTATION`と
  zod の応答スキーマ、`createStation(client, tournamentId, number): Promise<StationOption>`
  を追加する(contracts/startgg-upsert-station.md M5)。T003 を通す。
- [X] T008 src/features/stations/addStation.ts(新規)に、
  `addStation({ client: GraphQLClient | null, tournamentSlug, input, poolTableNumbers })`
  を実装する(contracts/startgg-upsert-station.md「追加処理の流れ」)。戻り値の型
  `AddStationResult`(`invalid`/`already-in-pool`/`added`(tableNumber,
  registration: `created`|`existing`|`pending`, reason?))をここで export する。
  最後に取得できた一覧をモジュール内のメモリに持ち、
  `suggestStationNumberForInput({ client, tournamentSlug, poolTableNumbers })`
  (一覧を取れれば最新から、取れなければ最後の一覧、無ければプールの対戦台から
  初期値を出す、research #5)も export する。T004 を通す。(T006・T007 に依存)
- [X] T009 src/infra/storage/poolRepository.ts(または呼び出し側の共通関数として
  src/features/stations/addStation.ts)に、`applyAddedStation(pool, result)`を追加する。
  `added`なら`tableNumbers`の末尾に番号を加え、`pending`なら`pendingStationNumbers`
  にも加えた新しい`Pool`を返す(重複は加えない)。US1 と US3 の両方から使う。
  (T005・T008 に依存)

**Checkpoint**: `npm test`で T002〜T004 が通る。画面にはまだ何も出ない。

---

## Phase 3: User Story 1 - 対戦カードの編集画面から対戦台を追加する (Priority: P1) 🎯 MVP

**Goal**: 編集画面の対戦台の選択欄の「＋ 追加」から番号を入れて追加し、そのまま
その対戦に割り当てる。start.gg に無ければ登録する。つながらなければ未登録として
追加し、強い注意書きを出して、次の同期で登録する。

**Independent Test**: 編集画面で start.gg に無い番号を追加すると、登録されて
選択肢に加わり割り当てられる。オフラインで追加すると、追加・割り当てされ、画面
上部に警告色の注意書きが出て、オンラインに戻した次の同期で登録されて消える。

### Tests for User Story 1

- [X] T010 [P] [US1] tests/integration/features/table-add.test.tsx(新規)に、編集
  画面からの追加の結合テストを書く: start.gg に無い番号 → 登録が1回呼ばれ、プールの
  対戦台に加わり、そのカードに割り当てられる(US1 シナリオ3)/登録済みの番号 →
  登録は呼ばれずプールに加わる(シナリオ2)/プールに既にある番号・不正な番号 →
  何も変わらず理由が`role="alert"`で出る(シナリオ4、FR-006)/入力欄の初期値が
  次の番号になる(シナリオ1)/次戦候補モーダルには「＋ 追加」が出ない。
- [X] T011 [P] [US1] 同じ tests/integration/features/table-add.test.tsx に、電波が
  無いときの結合テストを書く: 一覧の取得が失敗 → プールの対戦台と
  `pendingStationNumbers`に加わり、割り当てられ、選択肢に ⚠️ が付き、画面上部の
  スナックバーに「⚠️ 対戦台 N はまだ start.gg に登録されていません」が出る
  (シナリオ5、FR-007・FR-007a)/入力欄の初期値がプールの対戦台の最大番号+1になる。
- [X] T012 [P] [US1] tests/unit/features/sync/stationSync.test.ts(新規)に、同期での
  未登録の対戦台の扱いのテストを書く: 未登録の番号を登録して`pendingStationNumbers`
  から外す/start.gg に同じ番号が既にあれば登録せずに外す/登録失敗は残して
  `pushErrors`に「対戦台 N: 理由」が入る/一覧の取得失敗・`truncated`では何も登録
  せず残す/未登録の対戦台を割り当てたカードは`assignStation`を送らず
  `tableLocalOnly: true`のまま(エラーにならない)/登録できた同じ同期の中で、その
  カードの`assignStation`が送られる/未登録の件数が`pendingChangeCount`に含まれる
  (シナリオ6、FR-007b)。

### Implementation for User Story 1

- [X] T013 [US1] src/features/pool-progress/usePoolProgress.ts に
  `addTable(matchCardId, input): Promise<AddStationResult>`と
  `suggestTableNumber(): Promise<string>`を追加し、戻り値の型
  (`UsePoolProgressResult`)にも加える。`getStartggConfig`からトークンと
  `tournamentSlug`を取り(無ければ`client`はnull)、`addStation`を呼び、`added`なら
  `applyAddedStation`で`savePool`・`setPool`し、続けて既存の`assignTable`を呼ぶ。
  割り当てが失敗してもプールへの追加は戻さない(contracts/ui-add-table.md)。
  `pending`のときはスナックバーの読み直しを促す(T018 の仕組みを使う)。
  (T008・T009 に依存)
- [X] T014 [US1] src/features/pool-progress/TableChips.tsx に、任意の props
  `onAddTable?: (input: string) => Promise<AddStationResult>`・
  `onSuggestNumber?: () => Promise<string>`・`pendingNumbers?: string[]`を追加する。
  `onAddTable`があるときだけボタン群の最後に「＋ 追加」を出し、押すと番号の入力欄
  (`inputMode="numeric"`、初期値は`onSuggestNumber`の結果、取得中は「取得中…」)・
  「追加」・「キャンセル」を出す。処理中は「追加中…」で押せなくする。結果の表示は
  contracts/ui-add-table.md のとおり(`created`の短い通知、`pending`の警告色の通知、
  `invalid`/`already-in-pool`の`role="alert"`)。`pendingNumbers`に含まれる対戦台の
  ボタンには ⚠️ を付け、`aria-label`に「start.gg未登録」を含める。
- [X] T015 [US1] src/features/pool-progress/MatchCardEntry.tsx で、`TableChips`に
  `onAddTable={(input) => onAddTable(card.id, input)}`・`onSuggestNumber`・
  `pendingNumbers`を渡す。これらを受け取る props を`MatchCardEntry`に追加し、
  呼び出し元(src/features/pool-progress/MatchCardList.tsx・
  src/features/pool-progress/BracketBoard.tsx・
  src/features/pool-progress/PoolProgressScreen.tsx のうち`MatchCardEntry`へ props を
  渡している経路)から`usePoolProgress`の`addTable`・`suggestTableNumber`と
  `pool.pendingStationNumbers`を通す。src/features/pool-progress/NextMatchModal.tsx
  には渡さない。(T013・T014 に依存)
- [X] T016 [US1] src/features/sync/syncRunner.ts の`runSyncOnce`で、対戦カードの
  送信より前に未登録の対戦台を処理する(contracts/startgg-upsert-station.md
  「同期での未登録の対戦台の登録」)。`fetchStationList`で一覧と大会IDを取り、
  既にあれば外し、無ければ`createStation`、成功したら外し、失敗は`pushErrors`へ。
  更新した`pendingStationNumbers`を`savePool`する。解決した番号→IDを
  `resolveStationId`の対応表(`stationIdByNumber`)にも入れる。T012 を通す。
  (T005・T007 に依存)
- [X] T017 [US1] 同じ src/features/sync/syncRunner.ts で、`tableNumber`が
  `pendingStationNumbers`に残っているカードは`assignStation`の送信を飛ばし、
  `tableLocalOnly: true`のまま残す(`pushErrors`に入れない)。同期状況の
  `pendingChangeCount`(push失敗時・成功時の両方の計算)に、未登録の対戦台の件数を
  加える。(T016 に依存)
- [X] T018 [US1] src/features/sync/useSyncStatus.ts を変更し、5秒ごとの読み直しで
  対象プールの`pendingStationNumbers`も`getPool`で読み、`SyncStatus`と一緒に返す
  (戻り値を`{ status, pendingStationNumbers }`などに広げる。既存の呼び出し元は
  合わせて直す)。追加の直後に待たずに読み直せるよう、モジュール内の購読関数
  (例: `requestSyncStatusRefresh()`)を用意し、T013 から呼ぶ。
- [X] T019 [US1] src/features/sync/SyncStatusSnackbar.tsx を変更し、
  `pendingStationNumbers`が1件以上なら`isStale`に関わらず表示する。そのときは
  警告用のクラス(例: `sync-status-snackbar--warning`)を付け、
  「⚠️ 対戦台 {番号を「・」でつないだもの} はまだ start.gg に登録されていません。
  電波のある場所で同期されるまで、start.gg 側ではこの対戦台は割り当てられません。」を
  出す。`isStale`も当てはまるときは、既存の文言を続けて出す(research #7)。
  (T018 に依存)
- [X] T020 [P] [US1] src/app/global.css に、「＋ 追加」ボタン(`.tchip`の並びに合う
  見た目)・番号の入力欄と通知・未登録の ⚠️ 印・スナックバーの警告の見た目
  (既存の暗い`--ink`背景と区別できる警告色の背景と文字色、ライト/ダーク両方で
  読めるコントラスト)を追加する。
- [X] T021 [US1] T010〜T012 が通ることを確かめ、既存の
  tests/integration/features/table-assignment.test.tsx・
  tests/integration/features/table-sync-push.test.tsx・
  tests/integration/features/next-match-modal.test.tsx・
  tests/unit/features/sync/syncStatus.test.ts が変わらず通ることを確かめる
  (`npm test`)。

**Checkpoint**: US1 単独で使える(MVP)。プールに対戦台が1台以上あれば、編集画面から
追加・割り当て・オフライン時の未登録と同期まで動く。

---

## Phase 4: User Story 2 - プール開始時に対戦カードの編集画面から対戦台を登録する (Priority: P2)

**Goal**: プールの対戦台が0台でも、編集画面に対戦台の選択欄(「未設定」と「＋ 追加」)
を出す。

**Independent Test**: 対戦台を1台も選んでいないプールで編集画面を開くと選択欄が出て、
追加した対戦台がプールの対戦台になり、管理画面の対戦台設定にも選択済みで出る。

### Tests for User Story 2

- [X] T022 [P] [US2] tests/integration/features/table-add.test.tsx に、プールの対戦台が
  0台のときの結合テストを追加する: 編集画面に「未設定」と「＋ 追加」が出る/追加すると
  プールの対戦台が1台になり、空き台数の表示(PoolProgressScreen の空き台数)が出る
  ようになる/「状態・対戦台は選ぶとすぐ保存されます。」の注記が対戦台ありの文言になる
  (US2 シナリオ1・2)。

### Implementation for User Story 2

- [X] T023 [US2] src/features/pool-progress/MatchCardEntry.tsx の
  `showTableChips`を「`tableNumbers.length > 0`、または`onAddTable`が渡されている」に
  変える(contracts/ui-add-table.md、FR-008)。注記(`note-line`)の出し分けもこの値に
  従う。(T015 に依存)

**Checkpoint**: US1 と US2 が両方動く。プール開始時も編集画面だけで対戦台を登録できる。

---

## Phase 5: User Story 3 - 管理画面の対戦台設定からも新しい対戦台を登録する (Priority: P3)

**Goal**: 管理画面の対戦台設定でも番号を入れて対戦台を追加できる。start.gg に対戦台が
0台の大会でも追加の入力欄を出す。

**Independent Test**: 管理画面で start.gg に無い番号を追加すると登録されて選択済みに
なる。start.gg に対戦台が0台でも入力欄が出る。未登録の対戦台を選択から外すと未登録の
一覧からも外れる。

### Tests for User Story 3

- [X] T024 [P] [US3] tests/integration/features/admin.test.tsx に、管理画面の対戦台
  設定の結合テストを追加する: 番号を入れて追加 → 登録され、チェック済みで一覧に
  並ぶ/start.gg に対戦台が0台でも案内文と入力欄が出る/一覧の取得に失敗した状態でも
  追加でき、未登録として ⚠️ 付きで並ぶ/未登録の対戦台のチェックを外すと
  `pendingStationNumbers`からも外れる(US3 シナリオ1・2、FR-010)。

### Implementation for User Story 3

- [X] T025 [US3] src/features/pool-progress/TableCountSettingPanel.tsx に、props
  `onAddStation: (input: string) => Promise<AddStationResult>`・
  `suggestedNumber: string`・`pendingNumbers: string[]`を追加し、一覧の下に番号の
  入力欄と「追加」ボタンを出す。start.gg に対戦台が0台の案内文のときも入力欄を出す。
  結果の表示は T014 と同じ規則。未登録の番号(一覧に無いが`pendingNumbers`にある)は、
  既存の「一覧に存在しない番号(orphaned)」とは別に ⚠️ 付きの選択済みとして並べる。
- [X] T026 [US3] src/features/admin/TableSettingsPanel.tsx に追加の処理を実装する。
  `addStation`を呼び、`added`なら`applyAddedStation`で`savePool`・`setPool`し、一覧を
  取り直す。一覧の取得に失敗した状態(`stationState.status === "error"`)でも
  `TableCountSettingPanel`の追加欄を使えるようにする(start.gg の一覧が空のまま、
  プールの対戦台と未登録の番号を並べる)。`handleSetTableNumbers`で選択から外した番号は
  `pendingStationNumbers`からも外す。番号の初期値は`suggestStationNumberForInput`で出す。
  (T008・T009・T025 に依存)

**Checkpoint**: US1〜US3 がすべて動く。

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T027 [P] docs/usage.md の「2. 対戦台を設定する(管理画面「04 対戦台設定」)」と
  「2. 状態・対戦台を変える」に、対戦台をその場で追加できること・電波が無いときは
  未登録として追加され画面上部に ⚠️ の注意書きが出ること・同期で登録されることを
  書き足す。「困ったとき」に、注意書きが消えないとき(権限が無い等)の確認方法を足す。
- [X] T028 `npm run lint`・`npm run build`・`npm test`をすべて通す(原則III・V)。
- [ ] T029 quickstart.md シナリオ1 を手元で行う(`npm run dev`)。start.gg に書き込む
  手順(2・4・5)は**ユーザーの承認を得てから**行い、確認用に作った対戦台の削除を
  ユーザーに伝える。承認が無ければ、開発者ツールのオフライン状態での表示確認
  (手順5の前半)だけ行い、その旨を報告する。
- [X] T030 specs/006-stream-unassign-for-result/research.md の「再開時にやること」に、
  007 で追加した対戦台は配信が付かないこと(FR-011)と、T001 の実機確認の結果
  (`upsertStation`の挙動)を書き足す。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: 依存なし。承認待ちで止まる場合は Phase 2 を先に進めてよい
  (T001 の結果で contracts を見直す可能性があるのは T007・T008 の重複時の扱いのみ)。
- **Foundational (Phase 2)**: すべてのユーザーストーリーの前提。
- **US1 (Phase 3)**: Phase 2 のあと。
- **US2 (Phase 4)**: T015(US1 の編集画面への組み込み)に依存。
- **US3 (Phase 5)**: Phase 2 のあと。US1 とは独立に進められる(T025 は T014 の結果の
  表示規則を参考にするだけ)。
- **Polish (Phase 6)**: 必要なストーリーが揃ったあと。

### Task Dependencies(主なもの)

- T006 → T008、T007 → T008・T016、T005・T008 → T009
- T008・T009 → T013 → T015 → T023
- T014 → T015
- T016 → T017
- T018 → T019、T018 → T013(読み直しの呼び出し)
- T025 → T026

### Parallel Opportunities

- Phase 2: T002・T003・T004(テスト)と T005・T006・T007(実装)は別ファイルのため
  並行できる。
- US1: T010・T011・T012(テスト)は並行できる。T014(TableChips)・T016〜T017
  (syncRunner)・T018〜T019(スナックバー)・T020(CSS)は互いに別ファイルのため
  並行できる。
- US3 は US1 と並行して進められる。

---

## Parallel Example: User Story 1

```bash
# テストを先に並行して書く:
Task: "T010 編集画面からの追加の結合テスト in tests/integration/features/table-add.test.tsx"
Task: "T012 同期での未登録の対戦台のテスト in tests/unit/features/sync/stationSync.test.ts"

# 別ファイルの実装を並行して進める:
Task: "T014 「＋ 追加」と入力欄 in src/features/pool-progress/TableChips.tsx"
Task: "T016 未登録の対戦台の登録 in src/features/sync/syncRunner.ts"
Task: "T018 未登録の一覧の読み直し in src/features/sync/useSyncStatus.ts"
Task: "T020 見た目 in src/app/global.css"
```

---

## Implementation Strategy

### MVP First(US1 のみ)

1. Phase 1(承認が得られれば T001)
2. Phase 2(T002〜T009)
3. Phase 3(T010〜T021)
4. **止めて確認**: 編集画面からの追加・オフライン時の未登録と注意書き・同期での登録

### Incremental Delivery

1. Foundational → US1(MVP、006 の前提はここで満たされる)
2. US2(プール開始時の登録)
3. US3(管理画面からの登録)
4. Polish(使い方ガイド・lint/build/test・実機確認)

### Notes

- 原則VII: どのタスクの完了後も、ユーザーの指示なしにコミットしない。
- start.gg に書き込む確認(T001・T029)は、必ず事前にユーザーの承認を得る。
