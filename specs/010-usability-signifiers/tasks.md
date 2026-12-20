---

description: "Task list for 010-usability-signifiers"
---

# Tasks: 操作方法が自然に分かる画面にする

**Input**: Design documents from `/specs/010-usability-signifiers/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ui.md, quickstart.md

**Tests**: 既存の規約(`domain/rules`は`tests/unit/domain/rules/`、start.gg のマッピングは
`tests/contract/`、画面は`tests/integration/features/`)に従い、テストタスクを含める。

**Organization**: spec.md のユーザーストーリー(US1: P1 段階の案内、US2: P1 結果の報告、
US3: P2 最終マッチ後の案内、US4: P2 進行ルールの記入、US5: P3 ブラケットを詰める)ごとにまとめる。

> **2026-12-19 変更**: start.gg がスコアだけの報告に対応したため、US2 のゲームごとの入力(T002・
> T014〜T021 で作ったもの)を取り除き、T037〜T039 で置き換えた。以下の T002・T014〜T021 と、下の実装
> メモの T016・T018・T021 は当時の記録(research #2)。
>
> **2026-12-10 実装メモ**(`/speckit-implement`):
>
> - T036(画面の試用)は未実施。
> - T010/T011: 進行の段階では、帯に「卓を選んで呼び出す」ボタンを出さない(すぐ下の「次の対戦」に同じ
>   ボタンがあり、重複していたため)。帯には、そのボタンを指す案内文だけを出す。使われなくなった
>   `PoolOnboardingWizard.tsx`・`AttendancePanel.tsx`は削除した。
> - T012: 理由の印は、配信で進行中のため押せないカードに 📺 を足した。🔒(修正できない)は既存のもの、
>   ⏳(対戦者待ち)のカードは対戦台の割り当てのために押せるため、印は付けていない。
> - T013: tests/integration/features/pool-onboarding.test.tsx は段階の帯のテストに書き直した(T007 を兼ねる)。
> - T016・T021: 既存の結果入力の操作は、共通の補助関数 tests/integration/helpers/scoreEntry.ts
>   (ゲームごとの入力に置き換える)を使うように直した。「片方を選ぶともう片方が0」「同点・両者DQ・
>   両者Wでエラー」を確かめていたテストは、画面上その状態を作れなくなったため、勝ち数の表示・
>   選び直し・Bo3 での確定・同点では確定できない、のテストに置き換えた。
> - T018: Best of は`setGamesType`が1(Best of)のときだけ使う。
> - T026: 管理画面の進行ルールのテストは、tests/integration/features/notice-settings.test.tsx(新規)に
>   書いた(既存の notice.test.tsx はそのまま通る)。空のときの文言を変えたため、各テストの
>   「進行ルールをまだ取得できていません」は「進行ルールが設定されていません」に置き換えた。
> - T033: ブラケットの高さのテストは tests/integration/features/bracket-compact.test.tsx(新規)。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別ファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US5)

---

## Phase 1: Setup

新しい依存・設定は無いため、このフェーズの作業は無い。

---

## Phase 2: Foundational(すべてのユーザーストーリーの前提)

**Purpose**: 保存する項目を追加する(data-model.md)。既定値つきなので既存データはそのまま読める。

- [X] T001 src/domain/schemas/pool.ts に`noticeExplainedAt`(ISO|null、既定 null)・
  `progressStartedAt`(ISO|null、既定 null)・`acknowledgedFinalMatchIds`(string[]、既定 [])を
  追加し、src/features/admin/poolBootstrap.ts でプールを作り直すときに引き継ぐ。
- [X] T002 [P] src/domain/schemas/matchCard.ts に`bestOf`(number|null、既定 null)と
  `games`(`{ gameNum: number; winnerId: string }[]`|null、既定 null)を追加し、`MatchCard`をリテラルで
  作っている箇所(src/domain/rules/roundRobinGenerator.ts 等、`npm run build`で洗い出す)に既定値を足す。
- [X] T003 [P] src/domain/schemas/notice.ts に`winnersFinalMessage`・`losersFinalMessage`
  (string、既定 "")を追加する。
- [X] T004 [P] src/domain/schemas/setupShare.ts に任意の`rules`・`winnersFinalMessage`・
  `losersFinalMessage`(string、optional)を追加する(`v`は1のまま)。
- [X] T005 `npm test`で既存のテストが通ることを確かめる。(T001〜T004 に依存)

**Checkpoint**: 画面はまだ変わらない。

---

## Phase 3: User Story 1 - 次にやることが画面で分かる (Priority: P1) 🎯 MVP

**Goal**: プールの画面の上部に段階の帯(① 点呼 → ② 注意事項の説明 → ③ 進行)を出し、今やることと
開くボタンを示す。オンボーディングのモーダルを置き換える。押せる・押せないの手がかりをそろえる。

**Independent Test**: 未点呼のプールを開くと帯が「点呼」を強調し、ボタンで出欠の画面を開ける。全員の
出欠を付けると「説明」、「説明しました」を押すと「進行」に変わる。「とばして進行する」でも進行になる。

### Tests for User Story 1

- [X] T006 [P] [US1] tests/unit/domain/rules/poolStage.test.ts(新規)に`poolStage`のテストを書く:
  出欠未確認がいれば ROLL_CALL/全員確認済みで説明未記録なら BRIEFING/説明済みなら PROGRESS/
  呼び出し中・進行中・確定済みの対戦が1つでもあれば常に PROGRESS/`progressStartedAt`があれば PROGRESS。
- [X] T007 [P] [US1] tests/integration/features/pool-stage-guide.test.tsx(新規)に結合テストを書く:
  帯の表示と段階の切り替わり(点呼 → 説明 → 進行)/各段階のボタンで該当の画面が開く/
  「説明しました」で`noticeExplainedAt`が記録される/「とばして進行する」で`progressStartedAt`が記録
  される/オンボーディングのモーダルは出ない。

### Implementation for User Story 1

- [X] T008 [P] [US1] src/domain/rules/poolStage.ts(新規)に`poolStage(pool, entrants, matchCards)`を
  research #1 のとおり実装する。T006 を通す。
- [X] T009 [US1] src/features/pool-progress/usePoolProgress.ts に`markNoticeExplained()`と
  `startProgress()`(それぞれ`Pool`に時刻を保存して state を更新)を追加する。
- [X] T010 [US1] src/features/pool-progress/PoolStageGuide.tsx(新規)を contracts/ui.md「段階の帯」の
  とおり作る。説明の段階では進行ルール(`useNotice`の本文)と「説明しました」を出す。点呼の段階の画面の
  先頭には進行担当者の記録(既存の`StaffAssignmentPanel`)を置く。(T008・T009 に依存)
- [X] T011 [US1] src/features/pool-progress/PoolProgressScreen.tsx で、タブの上に`PoolStageGuide`を出し、
  `PoolOnboardingWizard`のモーダルを出さないようにする(`onboardingCompletedAt`による自動表示を
  やめる)。帯のボタンから選手タブ・次戦候補を開けるよう、タブの切り替えと次戦候補を開く処理を渡す。
  (T010 に依存)
- [X] T012 [US1] src/features/pool-progress/MatchCardEntry.tsx と src/app/global.css で、押せる・押せない
  の手がかりをそろえる(research #7): 押せるカードは枠+反応+カーソル、押せないカードは枠なし・薄い
  文字、理由の印(🔒 修正できない、📺 配信、⏳ 対戦者待ち)を付け、押すと短い説明を出す。
- [X] T013 [US1] 既存の tests/integration/features/pool-onboarding.test.tsx をオンボーディングのモーダル
  ではなく段階の帯の前提に直す(意図した挙動の変更、コメントに理由を書く)。T007 と既存の結合テストを
  通す。

**Checkpoint**: US1 単独で使える(MVP)。

---

## Phase 4: User Story 2 - start.gg と同じ感覚で結果を報告できる (Priority: P1)

**Goal**: ゲームごとに勝者を選ぶ結果入力にし、その順番で start.gg に記録する(#5)。

**Independent Test**: Game 1 から勝者を選ぶと勝ち数が出て、規定の勝ち数で確定でき、送信内容の
`gameData`が入力した順番になる。W・DQ は今まで通り確定できる。

### Tests for User Story 2

- [X] T014 [P] [US2] tests/unit/domain/rules/gameTally.test.ts(新規)に`requiredWins`
  (3→2、5→3、null→null)と`gameTally`(勝ち数、規定の勝ち数で確定可、bestOf 無しは勝ち越しで確定可、
  確定後は入力できない)のテストを書く。
- [X] T015 [P] [US2] tests/contract/startgg-operations.test.ts に、`PoolDetail`のセットの`bestOf`の
  取り込み(無ければ null)と、`buildReportBracketSetInput`が`games`の順番どおりに`gameData`を作る
  (`games`が無ければ今の動き)テストを追加する。
- [X] T016 [P] [US2] tests/integration/features/score-entry-modal.test.tsx を、ゲームごとの入力の結合
  テストに書き直す: 勝者を順に選ぶと勝ち数が出る/規定の勝ち数で行が増えず確定できる/前のゲームを
  押し直すとそれ以降が消える/確定で`games`・勝ち数・`winnerId`が保存される/W・DQ で確定できる/
  修正では既存の`games`が初期表示され、`games`が無い結果は仮の順番(負けた側の勝ち → 勝った側の勝ち)で
  表示される。

### Implementation for User Story 2

- [X] T017 [P] [US2] src/domain/rules/gameTally.ts(新規)に`requiredWins`・`gameTally`を実装する。
  T014 を通す。
- [X] T018 [US2] src/infra/startgg/operations.ts の`PoolDetail`クエリのセットに`setGamesType`・`bestOf`を
  足して`MatchCard.bestOf`に入れる。`buildReportBracketSetInput`を`games`があればその順番で`gameData`を
  作るよう変える。T015 を通す。(T002 に依存)
- [X] T019 [US2] src/features/sync/syncRunner.ts の`mergeMatchCard`の外側の包みで、`games`はローカルの
  値を保ち、`bestOf`は remote の値にする。(T002 に依存)
- [X] T020 [US2] src/features/pool-progress/ScoreEntryForm.tsx を contracts/ui.md「結果入力」のとおり
  ゲームごとの入力に作り直す。`MatchResultSubmission`に`games`を足し、
  src/features/pool-progress/usePoolProgress.ts の`recordResult`で保存する。(T017・T018 に依存)
- [X] T021 [US2] 既存の結果入力の結合テスト(tests/integration/features/match-result-entry.test.tsx・
  match-card-edit.test.tsx 等、0〜3 のボタンを使うもの)を、ゲームごとの入力の操作に直す。T016 を通す。

**Checkpoint**: US1・US2 がそろう。

---

## Phase 5: User Story 3 - 予選の最後の対戦が終わったときの案内が出る (Priority: P2)

**Goal**: 勝者側・敗者側の最後の対戦を確定したら、該当の説明をポップアップで出す(#2)。

**Independent Test**: 勝者側の最後の対戦を確定すると予選勝者側最終マッチ後説明が、敗者側の最後の対戦では
予選敗者側最終マッチ後説明が出る。説明が空・最後の対戦以外・確認済みでは出ない。

### Tests for User Story 3

- [X] T022 [P] [US3] tests/unit/domain/rules/finalMatch.test.ts(新規)に`finalMatchSide`のテストを書く
  (勝者側・敗者側それぞれの最大ラウンドの対戦、それ以外は null、シングルエリミは勝者側だけ)。
- [X] T023 [P] [US3] tests/integration/features/final-match-notice.test.tsx(新規)に結合テストを書く:
  出る(勝者側・敗者側、2人の名前と説明)/説明が空なら出ない/最後の対戦以外では出ない/確認後は
  修正しても出ない。

### Implementation for User Story 3

- [X] T024 [P] [US3] src/domain/rules/finalMatch.ts(新規)に`finalMatchSide`を実装する。T022 を通す。
- [X] T025 [US3] src/features/pool-progress/FinalMatchNoticeModal.tsx(新規)を contracts/ui.md の
  とおり作り、src/features/pool-progress/usePoolProgress.ts の`recordResult`(新しく確定したとき)で
  出す対戦を決め、「確認しました」で`Pool.acknowledgedFinalMatchIds`に記録する。
  src/features/pool-progress/PoolProgressScreen.tsx に表示する。T023 を通す。(T001・T024 に依存)

---

## Phase 6: User Story 4 - 進行ルールを本ツールで書ける (Priority: P2)

**Goal**: 管理画面で進行ルールと2つの説明を記入でき、Rules読込で start.gg から取り込める。自動の
取り込みをやめる。設定の共有で他の端末へ渡す(#3)。

**Independent Test**: 管理画面で進行ルールを書いて保存すると確認画面に出る。Rules読込で start.gg の
Rules が入力欄に入る。共有した端末にも進行ルールと説明が渡る。

### Tests for User Story 4

- [X] T026 [P] [US4] tests/integration/features/notice.test.tsx を、管理画面での記入の結合テストに
  書き直す: 進行ルールの保存と確認画面への反映/Rules読込(入力欄に入る、未保存の変更があれば置き換えの
  確認、Rules が空・取得失敗なら入力欄を変えず理由を出す)/2つの説明の保存/空のときの確認画面の案内
  「進行ルールが設定されていません…」/同期しても進行ルールが上書きされない。
- [X] T027 [P] [US4] tests/integration/features/setup-share.test.tsx に追加する: 渡す設定に進行ルールと
  2つの説明が入り、受け取った端末の`notice`に保存される/進行ルールが長いと QR を出さずリンクのコピー
  だけになり理由が出る。

### Implementation for User Story 4

- [X] T028 [US4] src/features/notice/noticeSync.ts を、保存しない`fetchEventRulesBody()`(Rules読込用)に
  変える。src/features/sync/syncRunner.ts と src/features/notice/useNotice.ts から自動の取り込みを外す。
  (T003 に依存)
- [X] T029 [US4] src/features/admin/NoticeAdminPanel.tsx を contracts/ui.md「管理画面『06 進行ルール』」
  のとおり作り直す(区画の見出しは src/app/AdminModeScreen.tsx で「進行ルール・案内文」に変える)。
  保存は`saveNotice`(緊急連絡先の判定`hasEmergencyContact`は本文から導出し直す)。(T028 に依存)
- [X] T030 [US4] src/features/notice/NoticeGate.tsx の空のときの文言を contracts/ui.md のとおり変える。
- [X] T031 [US4] src/domain/rules/setupShare.ts の`createSetupShare`に`notice`(任意)を受け取らせ、
  進行ルール・2つの説明を入れる。src/features/admin/SetupShareModal.tsx で QR の生成に失敗する・URL が
  1,500 文字を超えるときは QR を出さず理由を出す。src/features/admin/SetupReceiveScreen.tsx で、初期設定の
  完了時に受け取った内容を`Notice`として保存する。T026・T027 を通す。(T004・T029 に依存)

---

## Phase 7: User Story 5 - ブラケットを少ないスクロールで見渡せる (Priority: P3)

**Goal**: 対戦カードを2段の小さな形にし、`ROW_HEIGHT`を 160 → 72 にする(#7)。

**Independent Test**: 24人のプールのブラケットの高さが今の半分以下になり、カードの状態の色・押せる手がかり
が残っている。

- [X] T032 [US5] src/features/pool-progress/BracketBoard.tsx の`ROW_HEIGHT`を 72 にし、
  src/features/pool-progress/MatchCardEntry.tsx と src/app/global.css で対戦カードを2段(選手ごとに1行、
  シード・名前・スコア、卓番号・バッジは右肩に小さく)にする(research #6)。
- [X] T033 [US5] tests/integration/features/ に、24人のプールでブラケットの描画領域の高さが
  `HEADER_HEIGHT + 行数 × 72`になり、変更前(×160)の半分以下であることを確かめるテストを追加する
  (既存のブラケットの結合テストのファイルに追加してよい)。

---

## Phase 8: Polish & Cross-Cutting Concerns

- [X] T034 [P] docs/usage.md を新しい画面に合わせて直す(段階の帯、ゲームごとの結果入力、管理画面の
  「06 進行ルール・案内文」と Rules読込、最終マッチ後の案内、共有で進行ルールも渡ること)。
- [X] T035 `npm run lint`・`npm run build`・`npm test`をすべて通す(原則III・V)。
- [X] T037 [US2] `gameTally.ts`・`MatchCard`の`games`/`bestOf`・ゲームごとの入力画面とそのテストを
  取り除き、ScoreEntryForm.tsx と結果入力のテストを 010 より前の形に戻す。
- [X] T038 [US2] src/infra/startgg/operations.ts の`buildReportBracketSetInput`を、`gameData`の代わりに
  `entrant1Score`・`entrant2Score`を送る形にし、出場者を`slotIndex`の順に揃える(契約テストも更新)。
- [X] T039 [US2] docs/usage.md と本ディレクトリの文書を合わせ、lint・build・test を通す。
- [X] T040 [US1] 段階ごとに使うものだけを出し、進行の段階に「今やること」を出す(contracts/ui.md)。
  nextActions.ts・NextActionsPanel.tsx・RollCallList.tsx・OpenCardRequestContext.tsx とテストを追加する。
- [X] T041 [US1] 進行画面を screen-design.md のとおりに作り直す(contracts/ui.md「進行画面」)。次の対戦相手・卓の
  自動表示と start.gg からの取得を無くし、テストと docs/usage.md を合わせる。
- [ ] T036 quickstart.md「画面での確認(試用)」を、ユーザーと相談のうえ行う。start.gg に結果を送る
  確認は**ユーザーの承認を得てから**行う。行えない場合はその旨を報告する。

---

## Dependencies & Execution Order

- **Foundational (Phase 2)**: すべての前提。
- **US1・US2**: Phase 2 のあと、互いに独立(US2 は結果入力、US1 は段階の帯)。
- **US3**: Phase 2 のあと。`recordResult`を US2 と同じく触るため、US2 のあとに行う。
- **US4**: Phase 2 のあと。US1 の説明の段階は`useNotice`の本文を読むだけなので独立。
- **US5**: Phase 2 のあと。`MatchCardEntry.tsx`を US1(T012)と同じく触るため、US1 のあとに行う。

主な依存: T002 → T018・T019 → T020、T008・T009 → T010 → T011、T024 → T025、T028 → T029 → T031

### Parallel Opportunities

- Phase 2: T002・T003・T004 は並行できる。
- 各ストーリーのテスト(T006・T007、T014〜T016、T022・T023、T026・T027)は並行できる。
- 純粋関数(T008・T017・T024)は並行できる。

## Parallel Example: User Story 2

```bash
Task: "T014 gameTally のテスト in tests/unit/domain/rules/gameTally.test.ts"
Task: "T015 bestOf・gameData の契約テスト in tests/contract/startgg-operations.test.ts"
Task: "T017 gameTally in src/domain/rules/gameTally.ts"
```

## Implementation Strategy

1. Foundational(T001〜T005)
2. US1(T006〜T013)→ **止めて確認**: 段階の帯で点呼 → 説明 → 進行が分かる(MVP)
3. US2(T014〜T021)→ ゲームごとの結果入力(#5 の解決)
4. US3・US4(T022〜T031)
5. US5(T032・T033)
6. Polish(T034〜T036)

### Notes

- 原則VII: どのタスクの完了後も、ユーザーの指示なしにコミットしない。
- start.gg への書き込みを伴う確認(T036)は、必ず事前にユーザーの承認を得る。
