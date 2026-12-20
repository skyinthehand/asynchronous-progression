---

description: "Task list for 008-multi-device-setup"
---

# Tasks: 複数端末の初期設定をかんたんにする

**Input**: Design documents from `/specs/008-multi-device-setup/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/setup-share.md,
quickstart.md

**Tests**: 既存の規約(`domain/rules`の純粋関数は`tests/unit/domain/rules/`、画面を含む挙動は
`tests/integration/features/`)に従い、テストタスクを含める。

**Organization**: spec.md のユーザーストーリー(US1: P1 設定済みの端末から他の端末へ設定を渡す、
US2: P2 渡した設定が悪用されないようにする)ごとにまとめる。期限の値の埋め込みと受け取り時の
期限切れの判定は、US1 の受け取りにも必要なため土台(純粋関数)に置き、期限の表示・期限切れの
画面・コピーの文面は US2 に置く。

> **2026-12-03 実装メモ**(`/speckit-implement`):
>
> - T023(2台の端末での実機確認)は未実施。
> - T008/T017: 共有のモーダルは同じファイルのため、期限の帯・期限切れ・表示し直す・期限の説明つきの
>   コピーまで最初から含めて作った。QR コードはライブラリの SVG 文字列を使わず、`isDark`で`<rect>`を
>   並べて React で描いている(`dangerouslySetInnerHTML`を使わない)。
> - T010/T018: 受け取りの画面も同様に、期限切れの表示まで最初から含めて作った。
> - T006: `initialSelection`はマウント時の初期値としてだけ使う(呼び出し側が毎回新しいオブジェクトを
>   渡しても、選び直した状態を上書きしないため。biome の依存配列の警告は理由つきで抑止)。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別ファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1, US2)

---

## Phase 1: Setup

- [X] T001 `npm install qrcode-generator`で依存に追加し、package.json・package-lock.json が
  更新されることを確かめる(research #3)。`npm run build`が通ることを確かめる。

---

## Phase 2: Foundational(すべてのユーザーストーリーの前提)

**Purpose**: 渡す設定のスキーマと、作る・符号化する・読み取る純粋関数を用意する。

**⚠️ CRITICAL**: このフェーズが終わるまで、ユーザーストーリーの作業を始めない。

- [X] T002 [P] tests/unit/domain/rules/setupShare.test.ts(新規)に単体テストを書く:
  `createSetupShare(config, now)`の`expiresAt`が`now`+10分で、`token`・大会・イベント・
  フェーズ(名前を含む)が config から入り、`poolId`等は含まれない/config に必要な値が欠けて
  いれば null/日本語の名前を含む内容が`encodeSetupShare`→`buildSetupUrl`→`parseSetupShare`で
  元に戻る(`kind: "ok"`)/`#setup=`が無いハッシュ・空文字は`none`/base64url として壊れている・
  JSON でない・スキーマ違反(`v`が1でない、`token`が空等)は`invalid`/`now`が`expiresAt`以降なら
  `expired`(share つき)/`#foo=1&setup=...`のように他の値があっても読める。
- [X] T003 [P] src/domain/schemas/setupShare.ts(新規)に`SetupShareSchema`(zod、data-model.md の
  項目、`v: z.literal(1)`、文字列は`min(1)`、`expiresAt`は`datetime()`)と型`SetupShare`を定義する。
- [X] T004 src/domain/rules/setupShare.ts(新規)に`SETUP_SHARE_TTL_MS`(10分)、`createSetupShare`、
  `encodeSetupShare`(UTF-8→base64url、`=`なし)、`buildSetupUrl(baseUrl, share)`、
  `parseSetupShare(hash, now)`(例外を投げない)を contracts/setup-share.md・data-model.md の
  とおり実装する。`createSetupShare`は`StartggConfig`(src/domain/schemas/startggConfig.ts)を
  受け取り、`syncToken`・`tournamentSlug`・`tournamentName`・`eventId`・`eventName`・`phaseId`・
  `phaseName`のどれかが無ければ null を返す。T002 を通す。(T003 に依存)
- [X] T005 src/features/admin/completeInitialSetup.ts(新規)に、src/features/admin/InitLogin.tsx の
  `handleSelect`の中身(`saveStartggConfig`・`ensurePoolFromOption`)を
  `completeInitialSetup(option: ManagedPoolOption, token: string): Promise<void>`として切り出し、
  `runSync`は呼び出し側で行う形にする。InitLogin.tsx をこれを使う形に直し、既存の
  tests/integration/features/admin.test.tsx などが変わらず通ることを確かめる。
- [X] T006 [P] src/features/admin/TournamentDrillDown.tsx に任意の props
  `initialSelection?: RecentSelection`を足す。渡されたときは、`getStartggConfig`から読む直近の
  選択の代わりにそれを`recent`に使う(大会一覧の履歴の読み込みは今のまま)。`RecentSelection`を
  export する。

**Checkpoint**: `npm test`が通る。画面はまだ変わらない。

---

## Phase 3: User Story 1 - 設定済みの端末から他の端末へ設定を渡す (Priority: P1) 🎯 MVP

**Goal**: 設定済みの端末の「01 初期化」から QR コードとリンクを出し、受け取った端末は
トークンを入力せずにプールを選ぶだけで初期設定を終えられる。

**Independent Test**: 設定済みの端末で「他の端末に設定を渡す」を開くと QR とリンクのコピーが
出る。そのリンク(`#setup=`付き)で未設定の端末を開くと、プール一覧が出て、選ぶと設定が保存され
同期が走る。

### Tests for User Story 1

- [X] T007 [P] [US1] tests/integration/features/setup-share.test.tsx(新規)に結合テストを書く
  (tests/integration/features/table-add.test.tsx と同じ形で App を描画し、
  src/infra/startgg/operations.js をモックする): 設定済みの端末で管理画面へ入り
  「他の端末に設定を渡す」→ モーダルに QR コード(`svg`)と「リンクをコピー」が出る/
  `window.history.replaceState`で`#setup=...`(T004 の関数で作る)を付けてから App を描画すると、
  進行ルールの確認より前に「受け取った設定」の画面が出て、トークン入力欄は出ず、
  `listPhasePools`の結果のプール一覧が出る/プールを選ぶと`startggConfig`に受け取ったトークン・
  大会・イベント・フェーズ・プールが保存され、`fetchPoolDetail`(同期)が呼ばれる/描画後に
  `window.location.hash`から`setup=`が消えている/設定済みの端末で受け取ると上書きの確認が出て、
  「やめる」なら`startggConfig`は変わらない(US1-4)/壊れた`#setup=`なら「設定を読み取れません
  でした」が出て設定は変わらない(FR-007)。

### Implementation for User Story 1

- [X] T008 [US1] src/features/admin/SetupShareModal.tsx(新規)を作る。props は`config`と
  `onClose`。開いたときに`createSetupShare(config, new Date())`を作って state に持ち、
  `buildSetupUrl(location.origin + import.meta.env.BASE_URL, share)`の URL を
  `qrcode-generator`(誤り訂正 M)で SVG にして表示する(`dangerouslySetInnerHTML`を使う場合は、
  ライブラリが生成した SVG だけを入れる旨をコメントに書く。または`createSvgTag`の代わりに
  モジュールの`isDark`で`<rect>`を並べて React で描く)。「受け取る端末のカメラで読み取って
  ください」、渡す内容の説明(contracts/setup-share.md)、「リンクをコピー」(この時点では
  URL だけをコピー、文面は T014 で足す)を出す。既存の`Modal`を使う。(T001・T004 に依存)
- [X] T009 [US1] src/features/admin/InitLogin.tsx に、`getStartggConfig`の結果から
  `createSetupShare`が作れる(設定済み)ときだけ「他の端末に設定を渡す」ボタンを出し、押すと
  `SetupShareModal`を開く。(T005・T008 に依存)
- [X] T010 [US1] src/features/admin/SetupReceiveScreen.tsx(新規)を作る。props は
  `result`(`parseSetupShare`の`none`以外)と`onDone`。`invalid`・`expired`・`ok`の表示は
  contracts/setup-share.md「受け取り」のとおり(`expired`の文言は T016 で仕上げる)。`ok`では、
  `getStartggConfig`で`poolId`があれば上書きの確認を出し、進むと
  `TournamentDrillDown`に`token`と`initialSelection`を渡してプール一覧を出す。プールを選んだら
  `completeInitialSetup(option, share.token)`→`onDone()`→`runSync()`の順に行う。
  (T004・T005・T006 に依存)
- [X] T011 [US1] src/app/App.tsx で、最初の描画時に1回だけ`parseSetupShare(window.location.hash,
  new Date())`を行い(`useState`の初期化関数など)、`none`以外なら
  `window.history.replaceState(null, "", location.pathname + location.search)`でフラグメントを消して
  から、`NoticeGate`の代わりに`SetupReceiveScreen`を出す。`onDone`で通常の画面(`NoticeGate`)に
  戻る。(T010 に依存)
- [X] T012 [P] [US1] src/app/global.css に、共有のモーダル(QR を中央に大きく、白背景・余白つき)と
  受け取りの画面の見た目を足す。
- [X] T013 [US1] T007 を通し、既存の tests/integration/features/admin.test.tsx・
  tests/integration/features/pool-onboarding.test.tsx・tests/integration/features/notice.test.tsx が
  変わらず通ることを確かめる(`npm test`)。

**Checkpoint**: US1 単独で使える(MVP)。QR・リンクで2台目以降の初期設定ができる。

---

## Phase 4: User Story 2 - 渡した設定が悪用されないようにする (Priority: P2)

**Goal**: 共有の画面に有効期限(時刻・残り時間)を出し続け、期限が切れたら QR とコピーを消す。
コピーする文面にも期限を入れる。期限切れの受け取りは分かりやすく断る。

**Independent Test**: 共有の画面に期限の帯が出て1秒ごとに残り時間が減る。10分たつと QR と
コピーが消えて「表示し直す」が出る。コピーした文面に期限の時刻と「10分間」が入る。期限切れの
リンクでは受け取れない。

### Tests for User Story 2

- [X] T014 [P] [US2] tests/unit/domain/rules/setupShare.test.ts に`buildShareText(share, url)`の
  テストを足す: research #6 の文面どおり、大会・イベント・フェーズ名、期限の時刻(`HH:MM`、
  端末のローカル時刻)、「10分間」、URL が入る。
- [X] T015 [P] [US2] tests/integration/features/setup-share.test.tsx に足す
  (`vi.useFakeTimers({ shouldAdvanceTime: true })`で時間を進める): 共有のモーダルに
  「⏱ この QR コード・リンクは HH:MM まで(10分間)有効です」と残り時間が出て、時間を進めると
  減る/10分進めると QR とコピーが消え「有効期限が切れました」と「表示し直す」が出る/
  「表示し直す」で新しい期限の QR が出る/「リンクをコピー」で`navigator.clipboard.writeText`に
  期限の説明つきの文面が渡り「コピーしました(有効期限つき)」が出る/`writeText`が失敗すると
  同じ文面が読み取り専用の欄に出る/期限切れの`#setup=`で開くと「この設定の共有は有効期限が
  切れています」が出て設定は変わらない(US2-2)。

### Implementation for User Story 2

- [X] T016 [US2] src/domain/rules/setupShare.ts に`buildShareText(share, url)`を足す。T014 を通す。
- [X] T017 [US2] src/features/admin/SetupShareModal.tsx に、期限の帯(1秒ごとに残り時間を更新する
  `setInterval`、閉じたら解除)、期限切れの表示と「表示し直す」(新しい`createSetupShare`で作り
  直す)、「リンクをコピー」で`buildShareText`の文面を`navigator.clipboard.writeText`へ渡す処理と
  成功・失敗の表示を足す(contracts/setup-share.md)。(T008・T016 に依存)
- [X] T018 [US2] src/features/admin/SetupReceiveScreen.tsx の`expired`の表示を contracts の文言に
  仕上げ、「閉じる」で設定を変えずに通常の画面へ戻るようにする。(T010 に依存)
- [X] T019 [P] [US2] src/app/global.css に期限の帯(警告色の背景・太字、残り時間は等幅)と
  期限切れの表示の見た目を足す。
- [X] T020 [US2] T014・T015 を通す。(T016〜T019 に依存)

**Checkpoint**: US1・US2 がそろい、spec の受け入れシナリオをすべて満たす。

---

## Phase 5: Polish & Cross-Cutting Concerns

- [X] T021 [P] docs/usage.md の「事前準備」に「2台目以降の端末を設定する」を足す: 1台目の
  「01 初期化」で「他の端末に設定を渡す」を押す → 2台目以降のカメラで QR を読み取る(または
  「リンクをコピー」で送ったリンクを開く)→ プールを選ぶ。QR・リンクは10分で使えなくなること、
  トークンが含まれるので関係のない人に見せない・送らないこと、トークンを更新したら渡し直す
  ことも書く。
- [X] T022 `npm run lint`・`npm run build`・`npm test`をすべて通す(原則III・V)。
- [ ] T023 specs/008-multi-device-setup/quickstart.md シナリオ1 を手元で行う(PC とタブレット等の
  2台が必要。start.gg への書き込みは無い)。行えない場合はその旨を報告する。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: 依存なし。
- **Foundational (Phase 2)**: US1・US2 の前提。
- **US1 (Phase 3)**: Phase 1・2 のあと。
- **US2 (Phase 4)**: T008(共有のモーダル)・T010(受け取りの画面)のあと。
- **Polish (Phase 5)**: US1・US2 のあと。

### Task Dependencies(主なもの)

- T003 → T004 → T008・T010
- T005 → T009・T010、T006 → T010
- T008 → T009、T008 → T017
- T010 → T011、T010 → T018
- T016 → T017

### Parallel Opportunities

- Phase 2: T002(テスト)・T003(スキーマ)・T006(TournamentDrillDown)は並行できる。
- US1: T012(CSS)は他と並行できる。T008(共有)と T010(受け取り)は別ファイルのため、T004・T005 の
  あと並行できる。
- US2: T014・T015(テスト)と T019(CSS)は並行できる。

---

## Parallel Example: User Story 1

```bash
Task: "T008 SetupShareModal in src/features/admin/SetupShareModal.tsx"
Task: "T010 SetupReceiveScreen in src/features/admin/SetupReceiveScreen.tsx"
Task: "T012 見た目 in src/app/global.css"
```

---

## Implementation Strategy

### MVP First(US1 のみ)

1. Phase 1(T001)
2. Phase 2(T002〜T006)
3. Phase 3(T007〜T013)
4. **止めて確認**: QR・リンクで2台目以降の初期設定ができる(期限切れの受け取りは土台の判定で
   既に断られる)。

### Incremental Delivery

1. Setup + Foundational → US1(MVP)
2. US2(期限の表示・コピーの文面・期限切れの画面)
3. Polish(使い方ガイド・lint/build/test・実機での確認)

### Notes

- 原則VII: どのタスクの完了後も、ユーザーの指示なしにコミットしない。
- US1 単独では、共有の画面に有効期限の表示がまだ無い。ユーザー要望(期限の明示)のため、
  実運用には US2 まで入れる。
