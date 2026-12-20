---

description: "Task list for 009-call-order-fairness"
---

# Tasks: 試合の呼び出し順の見直し

**Input**: Design documents from `/specs/009-call-order-fairness/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/call-order.md, quickstart.md

**Tests**: 既存の規約(`domain/rules`の純粋関数は`tests/unit/domain/rules/`、同期は
`tests/unit/features/sync/`、start.gg のマッピングは`tests/contract/`、画面を含む挙動は
`tests/integration/features/`)に従い、テストタスクを含める。

**Organization**: spec.md のユーザーストーリー(US1: P1 勝者側の選手が長く待たされない、
US2: P2 プール全体の終わる時刻を大きく遅らせない)ごとにまとめる。US2 は呼び出し順の変更で
新しい作業は生まれず、シミュレーションでの確認が中心。

> **2026-12-03 実装メモ**(`/speckit-implement`):
>
> - T018(画面での確認)は、start.gg への結果の送信を伴うため承認が無く未実施。
> - T003: 結果の修正で完了時刻が変わらないことのテストは、修正の流れを既に持っている
>   tests/integration/features/match-card-edit.test.tsx に書いた(確定時に入ることは
>   match-result-entry.test.tsx)。
> - T009: 003 のテストのうち落ちたのは「遠さが同じなら敗者側を優先」の1件だけで、先着順のテスト
>   4件に置き換えた。他の「遠さ」のテストは、呼べる状態になった時刻が同じ(出場元の完了時刻なし)
>   場合に段の順で同じ結果になるため、名前とコメントだけ直して残した。
> - T014: 既存の結合テストは直さずに通った。
> - T015: シミュレーションの先着順(`fifo_call`)の並び(呼べる状態になった時刻 → 段 → 上)は実装と
>   同じ。合意した9ケースの終了時刻の差は最大 0.5 試合分(Issue #1 のコメントの表)。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別ファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1, US2)

---

## Phase 1: Setup

新しい依存・設定は無いため、このフェーズの作業は無い。

---

## Phase 2: Foundational(すべてのユーザーストーリーの前提)

**Purpose**: 対戦カードに完了時刻を持たせ、本ツールでの結果確定・start.gg の取り込み・同期の
マージで正しく入るようにする。

**⚠️ CRITICAL**: このフェーズが終わるまで、ユーザーストーリーの作業を始めない。

### Tests(Foundational)

- [X] T001 [P] tests/contract/startgg-operations.test.ts の「Q2: fetchPoolDetail」に、セットの
  `completedAt: 1792497996`(UNIX 秒)が`completedAt: "2026-10-19T…Z"`(`new Date(1792497996 * 1000).toISOString()`)
  になる/`completedAt: null`・項目なしは null になるテストを追加する。
- [X] T002 [P] tests/unit/features/sync/mergeCompletedAt.test.ts(新規)に、`mergeMatchCard`の
  完了時刻のテストを書く(tests/unit/features/sync/mergeStream.test.ts と同じ`makeCard`の形):
  ローカルに`completedAt`があれば remote の値より優先/ローカルが null なら remote の値/
  remote もマージ結果も未完了なら null/ローカルを優先する分岐(未送信の結果あり)でもローカルの
  値が残る。
- [X] T003 [P] tests/integration/features/match-result-entry.test.tsx に、結果を確定すると
  IndexedDB の対戦カードに`completedAt`(ISO 文字列)が入り、同じ対戦の結果を修正しても
  `completedAt`が変わらないテストを追加する。

### Implementation(Foundational)

- [X] T004 src/domain/schemas/matchCard.ts に`completedAt: z.string().datetime().nullable().default(null)`を
  追加し、用途(data-model.md)をコメントに書く。`MatchCard`をリテラルで作っている箇所
  (src/domain/rules/roundRobinGenerator.ts 等、`npm run build`の型エラーで洗い出す)に
  `completedAt: null`を足す。
- [X] T005 [P] src/infra/startgg/operations.ts の`PoolDetail`クエリのセットに`completedAt`を足し、
  `SetNodeSchema`に`completedAt: z.number().nullable().optional()`を足して、`toMatchCard`で ISO
  文字列(無ければ null)にする。T001 を通す。(T004 に依存)
- [X] T006 [P] src/features/pool-progress/usePoolProgress.ts の`recordResult`で、確定前のカード
  (`status !== "COMPLETED"`)の結果を確定するときだけ`completedAt: new Date().toISOString()`を
  入れる。修正(既に`COMPLETED`)では元の`completedAt`を保つ。T003 を通す。(T004 に依存)
- [X] T007 src/features/sync/syncRunner.ts の`mergeMatchCard`の外側の包み(006 で追加した
  `streamOverride`の扱いと同じ場所)で、`completedAt`を contracts/call-order.md「完了時刻の記録」の
  とおりにする。T002 を通す。(T004 に依存)

**Checkpoint**: `npm test`が通る。候補の順番はまだ変わらない。

---

## Phase 3: User Story 1 - 勝者側の選手が長く待たされない (Priority: P1) 🎯 MVP

**Goal**: 次の対戦の候補を先着順(呼べる状態になった時刻が早い順、同時ならラウンドの対応順、
さらに同じなら組合せ図で上)にする。

**Independent Test**: 先に呼べる状態になった勝者側の対戦が、あとから呼べる状態になった敗者側の
対戦より先に候補として出る。

### Tests for User Story 1

- [X] T008 [P] [US1] tests/unit/domain/rules/callOrder.test.ts(新規)に、`roundStage`が
  W1=1, L1=2, W2=3, L2=4, L3=5, W3=6, L4=7, L5=8(勝者側は`round`が正・`bracketSide: "WINNERS"`、
  敗者側は`round`が負・`bracketSide: "LOSERS"`)になるテストと、`computeCallableAt`が出場元2つの
  `completedAt`の遅いほう(ミリ秒)になり、出場元が null・見つからない・`completedAt`が null の枠は
  0 として扱うテストを書く。
- [X] T009 [US1] tests/unit/domain/rules/nextMatchSuggestion.test.ts を新しい規則に合わせて
  書き直す(003 の「遠さ」「遠さが同じなら敗者側」を確かめるテストは、意図した挙動の変更のため
  削除または置き換える): 先に呼べる状態になった勝者側の対戦が、あとから呼べる状態になった
  敗者側の対戦より先(US1-2)/呼べる状態になった時刻が同じなら段の小さい対戦が先(US1-4)/段も
  同じなら組合せ図で上が先/初戦どうしは段→上の順/離席中の選手がいる対戦は最後(既存の
  テストを残す)/未確定・BYE・配信台の対戦は出ない(既存のテストを残す)/対戦台が複数のとき、
  上の順で対戦台に割り当てられる。
- [X] T010 [US1] tests/unit/domain/rules/matchDistance.test.ts を削除する(T013 で
  src/domain/rules/matchDistance.ts を削除するため)。

### Implementation for User Story 1

- [X] T011 [P] [US1] src/domain/rules/callOrder.ts(新規)に`roundStage(card)`と
  `computeCallableAt(card, cardById)`を research #4・data-model.md のとおり実装する。T008 を通す。
- [X] T012 [US1] src/domain/rules/nextMatchSuggestion.ts の`compareByPriority`を data-model.md
  「候補の並び」(離席中→`computeCallableAt`→`roundStage`→slot→round・identifier)に置き換え、
  `computeMatchDistances`の利用をやめる。関数の説明コメントを新しい規則(spec FR-001〜FR-001b)に
  書き直す。`computeNextMatchSuggestions`の引数・戻り値は変えない。T009 を通す。
  (T011・T004 に依存)
- [X] T013 [US1] src/domain/rules/matchDistance.ts を削除し、他から参照されていないことを
  `npm run build`で確かめる。(T012 に依存)
- [X] T014 [US1] 既存の tests/integration/features/next-match-modal.test.tsx・
  tests/integration/features/next-match-away-priority.test.tsx・
  tests/integration/features/match-progression.test.tsx を流し、003 の順番を前提にしていて
  落ちるものは、新しい規則での正しい順番に期待値を直す(直した理由をテストのコメントに書く)。
  (T012 に依存)

**Checkpoint**: US1 単独で使える(MVP)。候補が先着順で出る。

---

## Phase 4: User Story 2 - プール全体の終わる時刻を大きく遅らせない (Priority: P2)

**Goal**: 先着順にしても、プールの終了が今より試合1つ分以上遅れないことを確かめて残す。

**Independent Test**: シミュレーションで、合意したケースの終了時刻の差が試合1つ分以内。

- [X] T015 [US2] specs/009-call-order-fairness/simulation/sim.py の`fifo_call`(先着順)の比較の
  並び(呼べる状態になった時刻→段→上)が、T012 で実装した`compareByPriority`と同じであることを
  確かめる。違えばシミュレーション側を実装に合わせ、`python3 -I table.py`を流し直して、合意した
  9ケース(16人4台、24人4台、24人6台、32人4台、32人8台、48人6台、48人8台、64人8台、64人16台)の
  終了時刻の差が試合1つ分以内であることを確かめる(spec SC-002)。

**Checkpoint**: US1・US2 がそろう。

---

## Phase 5: Polish & Cross-Cutting Concerns

- [X] T016 [P] docs/usage.md の「1. 次の対戦を呼び出す」の候補の選ばれ方の説明を、先着順
  (呼べる状態になった順。同時なら早いラウンドから)に書き直す。
- [X] T017 `npm run lint`・`npm run build`・`npm test`をすべて通す(原則III・V)。
- [ ] T018 specs/009-call-order-fairness/quickstart.md「画面での確認」を手元で行う(start.gg への
  書き込み(結果の送信)を伴うため、**ユーザーの承認を得てから**行う)。承認が無ければ行わず、
  その旨を報告する。

---

## Dependencies & Execution Order

- **Foundational (Phase 2)**: US1 の前提(`computeCallableAt`が`completedAt`を使うため)。
- **US1 (Phase 3)**: Phase 2 のあと。
- **US2 (Phase 4)**: T012 のあと。
- **Polish (Phase 5)**: US1・US2 のあと。

主な依存: T004 → T005・T006・T007・T012、T011 → T012 → T013・T014・T015

### Parallel Opportunities

- Phase 2: T001・T002・T003(テスト)は並行できる。T005・T006 は別ファイルのため T004 のあと並行できる。
- US1: T008(テスト)と T011(callOrder.ts)は並行できる。
- Polish: T016 は他と並行できる。

## Parallel Example: User Story 1

```bash
Task: "T008 callOrder のテスト in tests/unit/domain/rules/callOrder.test.ts"
Task: "T011 callOrder in src/domain/rules/callOrder.ts"
```

## Implementation Strategy

1. Foundational(T001〜T007)
2. US1(T008〜T014)→ **止めて確認**: 候補が先着順で出る(MVP)
3. US2(T015)
4. Polish(T016〜T018)

### Notes

- 原則VII: どのタスクの完了後も、ユーザーの指示なしにコミットしない。
- start.gg への書き込みを伴う確認(T018)は、必ず事前にユーザーの承認を得る。
