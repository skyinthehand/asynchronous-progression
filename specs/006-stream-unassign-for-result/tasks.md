---

description: "Task list for 006-stream-unassign-for-result"
---

# Tasks: 配信台を強制的に外して結果入力する

**Input**: Design documents from `/specs/006-stream-unassign-for-result/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md,
contracts/stream-override.md, quickstart.md

**Tests**: 001〜007 の規約(`domain/rules`の純粋関数は`tests/unit/domain/rules/`、
features 層の処理は`tests/unit/features/`、start.gg API のマッピングは`tests/contract/`、
画面を含む挙動は`tests/integration/features/`)に従い、テストタスクを含める。

**Organization**: spec.md のユーザーストーリー(US1: P1 配信されなかった対戦の結果を
入力する、US2: P2 配信側の操作と被らないようにする)ごとにまとめる。確認モーダル本体と
成功の流れは US1、強い警告の見た目・リマインド・失敗時/確定済み/配信中の扱いは US2 に置く。

**用語**: 配信台と対戦台は、セットに対してそれぞれ別個に設定されるもの(ひも付いて
いない)。「上書き」は、配信台で進める予定だった対戦に対戦台を割り当て、対戦台での
進行に切り替えること(spec Clarifications)。

> **2026-12-01 実装メモ**(`/speckit-implement`):
>
> - T001(start.gg の実機確認)と T023(画面での手動確認)は、start.gg への書き込みの
>   承認が無いため未実施。
> - T004: `mergeMatchCard`のテストは table-assignment.test.tsx ではなく、単体テスト
>   tests/unit/features/sync/mergeStream.test.ts(新規)に書いた。
> - T008: 当初の contracts は「配信の有無・IDは常に start.gg の値」としていたが、既存の
>   005 のテスト(未送信の結果がある間はローカルの配信の有無を保つ、005 Edge Cases)と
>   食い違ったため、配信の有無・IDは 005 どおり内側のマージに従い、上書きの記録だけを
>   引き継ぐ形にした(contracts/stream-override.md も更新済み)。
> - T012: 上書きの記録に残す配信のIDは、上書き直前に取得した start.gg の最新の値を使う
>   (この変更より前に同期したカードは`streamId`を持たないため)。
> - T014/T018: 確認モーダルは最初から強い警告の見た目・リマインド・失敗時の表示を含めて
>   作った(同じファイルのため)。
> - 既存の tests/integration/features/stream-lock.test.tsx の「配信予定のカードは押せない」
>   確認は、FR-001 で意図して挙動を変えたため、タップで確認モーダルが開く(編集モーダルは
>   開かない)ことを確かめる内容に改めた。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別ファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1, US2)

## Path Conventions

Single project 構成(plan.md の Project Structure どおり)。

---

## Phase 1: Setup

**Purpose**: start.gg の実際の挙動を確かめる。新しい依存の追加は無い。

- [ ] T001 **ユーザーの承認を得てから**、specs/006-stream-unassign-for-result/quickstart.md
  シナリオ0 をテスト大会で行う(配信を割り当てた対戦に`assignStation`で対戦台を割り当て、
  start.gg 上で配信の割り当てが外れるか・残るかを記録する。007 の`upsertStation`の確認も
  合わせて行う)。結果を specs/006-stream-unassign-for-result/research.md #1 と
  specs/007-add-station-from-picker/research.md #1 に書き足す。承認が得られない場合は
  スキップする(どちらの結果でも実装は同じ、research #2)。

---

## Phase 2: Foundational(すべてのユーザーストーリーの前提)

**Purpose**: 対戦カードに配信のIDと上書きの記録を持たせ、配信ロックの判定を
「上書きした配信と一致しなければロック」に変える。同期でも正しく引き継ぐ。

**⚠️ CRITICAL**: このフェーズが終わるまで、ユーザーストーリーの作業を始めない。

### Tests(Foundational)

- [X] T002 [P] tests/unit/domain/rules/streamLock.test.ts に、data-model.md の判定表の
  4行(配信なし/配信A・記録なし/配信A・記録A/配信B・記録A)の`isStreamLocked`と
  `streamBadgeLabel`(上書きした対戦はバッジが null)のテスト、`canOverrideStream`の
  テスト(未着手・呼び出し中で配信ロック中なら true、進行中・確定済み・配信なし・
  上書き済み・`readOnly`・`isPreviewMode`では false)を追加する。既存のテストは
  `makeCard`で`streamId`を合わせて渡すよう直す(`isStreamed: true`のカードには
  `streamId: "stream-1"`)。
- [X] T003 [P] tests/contract/startgg-operations.test.ts の「Q2: fetchPoolDetail」に、
  `stream: { id: 55 }`のセットが`isStreamed: true, streamId: "55"`、`stream: null`/
  未指定のセットが`isStreamed: false, streamId: null`になるテストを追加する。
- [X] T004 [P] tests/integration/features/table-assignment.test.tsx(mergeMatchCard を
  直接検証している既存のファイル)に、`mergeMatchCard`の配信の扱いのテストを追加する:
  ローカルを優先する分岐(未送信の結果あり・`localOnly`の先行反映)でも`streamId`/
  `isStreamed`は remote の値になる/remote の`streamId`が null なら`streamOverride`が
  null になる/remote に配信が残っていれば`streamOverride`はローカルの値のまま
  (contracts/stream-override.md「同期でのマージ」)。

### Implementation(Foundational)

- [X] T005 src/domain/schemas/matchCard.ts に、`streamId: z.string().nullable().default(null)`と
  `streamOverride: z.object({ streamId: z.string(), overriddenAt: z.string().datetime() }).nullable().default(null)`
  を追加し、それぞれ用途のコメント(data-model.md)を書く。src/domain/rules/roundRobinGenerator.ts
  など`MatchCard`をリテラルで作っている箇所があれば`streamId: null, streamOverride: null`を足す
  (`npm run build`の型エラーで洗い出す)。
- [X] T006 src/domain/rules/streamLock.ts の`isStreamLocked`を data-model.md の式に変え、
  `streamBadgeLabel`は`isStreamLocked`が false ならバッジを出さないようにする。
  `canOverrideStream(card, { readOnly, isPreviewMode })`を追加する。T002 を通す。(T005 に依存)
- [X] T007 [P] src/infra/startgg/operations.ts の`toMatchCard`相当の箇所(`isStreamed:
  Boolean(set.stream)`の行)で、`streamId: set.stream ? String(set.stream.id) : null`と
  `streamOverride: null`も返す。T003 を通す。(T005 に依存)
- [X] T008 src/features/sync/syncRunner.ts の`mergeMatchCard`を、内部の判定はそのままに
  外側で包み、どの分岐の結果にも`streamId`・`isStreamed`は remote の値、`streamOverride`は
  「remote の`streamId`が null なら null、そうでなければ local の値」を当てはめる
  (再帰呼び出しがあるため、既存の本体を`mergeMatchCardInner`に改名して export 名は維持する)。
  T004 を通す。(T005 に依存)
- [X] T009 既存の tests/unit/domain/rules/streamLock.test.ts・
  tests/integration/features/stream-lock.test.tsx・tests/unit/domain/rules/nextMatchSuggestion
  関連のテストが通ることを確かめる(上書きしていない配信の対戦は従来どおりロック・
  次戦候補から除外)。必要なら fixture に`streamId`を足す。(T006〜T008 に依存)

**Checkpoint**: `npm test`が通る。画面の動きはまだ変わらない(上書きの記録を付ける
操作が無いため)。

---

## Phase 3: User Story 1 - 配信されなかった対戦の結果を入力する (Priority: P1) 🎯 MVP

**Goal**: 配信予定でロックされた対戦をタップすると確認モーダルが開き、対戦台を選んで
「外して続ける」と start.gg でその対戦台が割り当てられ、ロックが外れて通常の編集
モーダルが開く。以後の同期でもロックされない(別の配信が付いた場合を除く)。

**Independent Test**: 配信予定のカードをタップ→対戦台を選んで外す→通常の編集モーダルで
結果を入力できる。同期後もロックされず、配信バッジも出ない。

### Tests for User Story 1

- [X] T010 [P] [US1] tests/unit/features/streamOverride/overrideStream.test.ts(新規)に、
  contracts/stream-override.md「上書きの処理」の 1〜6 のテストを書く: `client`無しで
  `unavailable`/一覧の取得失敗で`unavailable`/一覧に無い対戦台で`failed`/
  `fetchPoolDetail`でそのセットが COMPLETED なら`already-completed`(割り当てない)/
  `fetchPoolDetail`の失敗で`unavailable`/`assignStationToSet`の失敗で`failed`(理由つき)/
  成功時に`tableNumber`・`tableLocalOnly: false`・`streamOverride.streamId`(上書き前の
  `card.streamId`)が保存され`overridden`を返す。start.gg 呼び出しはモックする。
- [X] T011 [P] [US1] tests/integration/features/stream-override.test.tsx(新規)に、成功の
  流れの結合テストを書く(tests/integration/features/table-add.test.tsx と同じ形で App を
  描画し、operations をモック): 配信予定(未着手、`isStreamed: true, streamId: "st-1"`)の
  カードをタップ→確認モーダルが開く(US1-1)/選択肢にプールの対戦台が出て、
  `pendingStationNumbers`の対戦台は出ない/対戦台を選ぶまで「外して続ける」が押せない
  (US1-6)/対戦台を選んで外す→`assignStationToSet`が呼ばれ、確認モーダルが閉じて
  「WFの編集」モーダルが開き、結果を入力して保存できる(US1-2)/「キャンセル」→
  何も保存されずロックのまま(US1-3)/モーダル内の「＋ 追加」で追加した対戦台
  (`created`)が選ばれ、そのまま外せる/上書き後に同期(`fetchPoolDetail`が同じ
  `streamId`を返す)してもロックされず配信バッジも出ない、別の`streamId`を返すと再び
  ロックされる(US1-4、FR-005a)。

### Implementation for User Story 1

- [X] T012 [US1] src/features/streamOverride/overrideStream.ts(新規)に、
  `StreamOverrideResult`型と`overrideStream({ client, poolId, tournamentSlug, card, tableNumber })`
  を contracts/stream-override.md「上書きの処理」の 1〜6 のとおり実装する。保存は
  `getMatchCardsByPool`等で最新のカードを読み直してから`saveMatchCard`する。T010 を通す。
  (T005・T007 に依存)
- [X] T013 [US1] src/features/pool-progress/usePoolProgress.ts に
  `overrideStream(matchCardId, tableNumber): Promise<StreamOverrideResult>`を追加し、
  `UsePoolProgressResult`にも加える。`getStartggConfig`からトークンと大会を取り、
  `overrideStream`を呼び、`overridden`なら保存後のカードで`matchCards`の state を更新する。
  `already-completed`なら`runSync()`を呼んで終わったら`reload`する。(T012 に依存)
- [X] T014 [US1] src/features/pool-progress/StreamOverrideModal.tsx(新規)を作る。
  既存の`Modal`(src/components)を使い、props は`card`・`tableNumbers`(選択肢、
  未登録を除いたもの)・`matchCards`・`pendingNumbers`・`onOverride(tableNumber)`・
  `onAddTable?`・`onSuggestNumber?`・`onClose`・`onOverridden()`。中身は、見出し
  「配信台から外して結果を入力しますか?」、`TableChips`(`value`はモーダル内の state、
  `onSelect`で state を変えるだけ、`onAddTable`の結果が`created`/`existing`ならその番号を
  選択、`pending`なら「start.ggに未登録の対戦台は使えません」を表示)、「外して続ける」
  (未選択・処理中は無効、処理中は「外しています…」)、「キャンセル」。`overridden`なら
  `onOverridden()`を呼ぶ。失敗時の表示は T018 で足す。
- [X] T015 [US1] src/features/pool-progress/MatchCardEntry.tsx で、`canOverrideStream(card,
  { readOnly, isPreviewMode })`が true のときは、カードのタップ・Enter/Space で
  `StreamOverrideModal`を開く(`canEdit`が false のままでも開けるよう`openEditModal`と
  `handleKeyDown`を分岐させる)。`isPreviewMode`は`readOnly`で代用されている場合はそれを
  使う。`onOverride`には`TableAdditionContext`経由で渡す`overrideStream`を使う
  (src/features/pool-progress/TableAdditionContext.tsx に`overrideStream`を追加し、
  src/features/pool-progress/PoolProgressScreen.tsx の Provider で`usePoolProgress`の
  `overrideStream`を渡す)。`onOverridden`で確認モーダルを閉じ、通常の編集モーダル
  (`setEditModalOpen(true)`)を開く。選択肢は`tableNumbers`から
  `pendingNumbers`を除いたもの。(T013・T014 に依存)
- [X] T016 [US1] T010・T011 を通し、既存の tests/integration/features/stream-lock.test.tsx・
  tests/integration/features/table-add.test.tsx が変わらず通ることを確かめる(`npm test`)。

**Checkpoint**: US1 単独で使える(MVP)。配信予定の対戦を対戦台に移して結果を入力できる。

---

## Phase 4: User Story 2 - 配信側の操作と被らないようにする (Priority: P2)

**Goal**: 確認モーダルを警告色と絵文字の強い見た目にし、リマインド文言を必ず出す。
失敗・電波が無い・start.gg で確定済み・配信中(進行中)のそれぞれで、ロックを外さずに
理由を示す。

**Independent Test**: モーダルが通常のモーダルと区別できる見た目でリマインド文言を出す。
割り当て失敗・電波が無いときは理由が出てロックのまま。確定済みは上書きしない。配信中の
カードはタップしても何も開かない。

### Tests for User Story 2

- [X] T017 [P] [US2] tests/integration/features/stream-override.test.tsx に追加する:
  モーダルに「🚨 プールで試合中である、もしくは、プールで試合が終わったことを必ずこの
  タイミングで再確認してください。」と配信担当者への確認の注意が出て、モーダルに
  `stream-override-modal`クラスが付く(US2-1、FR-002)/配信中(進行中、配信あり)のカードは
  タップしても確認モーダルも編集モーダルも開かない(US2-2、FR-010)/
  `assignStationToSet`が失敗→理由が`role="alert"`で出て、モーダルは開いたまま、カードは
  ロックのまま(US2-3、FR-005)/`fetchStationList`が失敗(電波が無い)→「start.ggに
  つながらないため、配信台を外せません」が出てロックのまま/`fetchPoolDetail`がその
  セットを COMPLETED で返す→割り当てずに「start.ggで既に結果が入力されています」を出して
  閉じ、同期が走る(US2-4、FR-008)/確定済みで配信ありのカードはタップしても何も開かない
  (FR-009)。

### Implementation for User Story 2

- [X] T018 [US2] src/features/pool-progress/StreamOverrideModal.tsx に、強い警告の見た目と
  文言を足す: 見出しの先頭に「⚠️」、リマインド「🚨 プールで試合中である、もしくは、
  プールで試合が終わったことを必ずこのタイミングで再確認してください。」(警告の帯)、
  「配信側で既に進行・結果入力されている可能性があります。配信担当者にも確認して
  ください。」。`Modal`に`className="stream-override-modal"`を渡せるようにする(必要なら
  src/components の`Modal`に`className`の props を追加)。結果が`failed`/`unavailable`なら
  理由を`role="alert"`で出してモーダルを開いたままにし、`already-completed`なら
  「start.ggで既に結果が入力されています。start.ggの結果を取り込みます。」を出してから
  閉じる。(T014 に依存)
- [X] T019 [P] [US2] src/app/global.css に、確認モーダルの警告の見た目を追加する:
  `.stream-override-modal`の枠を`--warn`の太線にし、リマインドの帯を`--warn`背景・
  `--paper`文字・太字にする(007 の`.sync-status-snackbar--warning`と揃える)。
- [X] T020 [US2] T017 を通す。配信中・確定済みのカードで確認モーダルが開かないことは
  T006 の`canOverrideStream`と T015 の分岐で満たされるはずなので、通らなければ
  そこを直す。(T018・T019 に依存)

**Checkpoint**: US1・US2 がそろい、spec の受け入れシナリオをすべて満たす。

---

## Phase 5: Polish & Cross-Cutting Concerns

- [X] T021 [P] docs/usage.md の「2. 状態・対戦台を変える」または「3. 結果を入力する」に、
  配信予定の対戦を対戦台に移して結果を入力する手順(確認モーダル、プールで試合中・終了を
  再確認すること、電波が必要なこと、配信中の対戦は対象外)を書き足す。「困ったとき」の
  「対戦カードをタップしても開かない」に、配信中の対戦はタップしても開かないことを足す。
- [X] T022 `npm run lint`・`npm run build`・`npm test`をすべて通す(原則III・V)。
- [ ] T023 specs/006-stream-unassign-for-result/quickstart.md シナリオ1 を手元で行う。
  start.gg に書き込む手順は**ユーザーの承認を得てから**行う。承認が無ければ行わず、その旨を
  報告する。
- [X] T024 specs/006-stream-unassign-for-result/spec.md の Status を「実装済み」に更新し、
  T001 の結果があれば research.md #1 の「未検証」の記述を直す。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: 依存なし。承認待ちなら飛ばして Phase 2 へ進んでよい。
- **Foundational (Phase 2)**: US1・US2 の前提。
- **US1 (Phase 3)**: Phase 2 のあと。
- **US2 (Phase 4)**: T014(確認モーダル)・T015(画面への組み込み)のあと。
- **Polish (Phase 5)**: US1・US2 のあと。

### Task Dependencies(主なもの)

- T005 → T006・T007・T008 → T009
- T005・T007 → T012 → T013 → T015
- T014 → T015、T014 → T018
- T018・T019 → T020

### Parallel Opportunities

- Phase 2: T002・T003・T004(テスト)は並行できる。T007 は T006・T008 と別ファイルのため並行できる。
- US1: T010・T011(テスト)は並行できる。T012(処理)と T014(モーダル)は別ファイルのため並行できる。
- US2: T019(CSS)は T018 と並行できる。

---

## Parallel Example: User Story 1

```bash
Task: "T010 上書きの処理の単体テスト in tests/unit/features/streamOverride/overrideStream.test.ts"
Task: "T011 成功の流れの結合テスト in tests/integration/features/stream-override.test.tsx"

Task: "T012 overrideStream in src/features/streamOverride/overrideStream.ts"
Task: "T014 StreamOverrideModal in src/features/pool-progress/StreamOverrideModal.tsx"
```

---

## Implementation Strategy

### MVP First(US1 のみ)

1. Phase 1(承認が得られれば T001)
2. Phase 2(T002〜T009)
3. Phase 3(T010〜T016)
4. **止めて確認**: 配信予定の対戦を対戦台に移して結果を入力できる。同期後もロックされない。

### Incremental Delivery

1. Foundational → US1(MVP)
2. US2(強い警告・失敗時の扱い)
3. Polish(使い方ガイド・lint/build/test・画面での確認)

### Notes

- 原則VII: どのタスクの完了後も、ユーザーの指示なしにコミットしない。
- start.gg に書き込む確認(T001・T023)は、必ず事前にユーザーの承認を得る。
- US1 単独でリリースすると、確認モーダルに強い警告とリマインド文言がまだ無い。
  ユーザー要望(FR-002)のため、実運用には US2 まで入れる。
