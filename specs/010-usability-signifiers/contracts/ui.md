# Contract: 画面の振る舞い

## 進行画面(`PoolProgressScreen.tsx`、2026-12-20 作り直し)

画面の構成と決めた理由は [screen-design.md](../screen-design.md) を正とする。ここでは部品の対応だけを示す。

| 部品 | 役割 |
|---|---|
| `ProgressHeader.tsx` | プール名・完了数・上部のボタン・メニュー。同期の状態は問題があるときだけ出す |
| `RollCallList.tsx` | 点呼の段階。[全員出席にする]は未確認の選手だけを出席にする |
| `NoticePage.tsx` | 説明の段階([説明しました]で`Pool.noticeExplainedAt`を記録)と、メニューからの読み返し |
| `NextActionsPanel.tsx`・`nextActions.ts` | 今やること。先頭の1件だけを出し、残りは「ほか N 件」で開く |
| `CallMatchModal.tsx` | まだ始まっていない対戦。どこから開いても同じ |
| `MatchCardEditModal.tsx` | 呼び出し中・進行中・完了・対戦者未確定・不戦勝の対戦 |
| `PlayersPage.tsx`・`TableStatusPage.tsx`・`FinalsGuidePage.tsx`・`PoolInfoPage.tsx` | 点呼・離席、台状況、本戦案内、プール情報・担当者 |

- 段階の判定(`poolStage.ts`)は変えない。「とばして進行する」は無くした。`Pool.progressStartedAt`は、以前の版で
  とばした記録を読むためだけに残す。
- 今やることの順: 呼び出し(1件)→ 進行中にする → 結果入力。呼べる対戦に離席中の選手がいるときは
  呼び出しを最後に回す。配信台の対戦は含めない。
- 呼び出し・進行中にしたあとは、次の候補があれば続けて開く。
- 「本戦案内」は、予選を終えた選手(`computePoolFinished`)がいるときだけ出す。
- 次の対戦相手・卓の自動表示と、start.gg からの取得(`fetchNextMatch`、`Entrant.nextMatch`)は無くした。

## 結果入力(`ScoreEntryForm.tsx`、変更なし)

- 選手ごとに`DQ` `0` `1` `2` `3` `W`から1つ選ぶ。片方を選ぶと、もう片方は 0 になる。
- start.gg には両者のスコアと勝者だけを送る(research #2)。

## 最終マッチ後のポップアップ(`FinalMatchNoticeModal.tsx`、新規)

- `recordResult`で新しく確定した対戦が`finalMatchSide`に当てはまり、該当の説明が空でなく、
  `acknowledgedFinalMatchIds`に無ければ出す。
- 見出し「予選勝者側の最終マッチが終わりました」/「予選敗者側の最終マッチが終わりました」、
  その対戦の2人の名前、説明の本文、[確認しました](ID を記録して閉じる)。

## 管理画面「06 進行ルール」(`NoticeAdminPanel.tsx`の作り直し)

- 見出しを「06 進行ルール・案内文」にする。
- 進行ルール: 複数行の入力欄、[Rules読込] とその下の説明「start.gg の対象イベントの Rules 欄の
  内容を入力欄に読み込みます。保存するまで確定しません。」、[保存]。
  - Rules読込: 入力欄に未保存の変更があれば置き換えの確認。Rules が空・取得できないときは入力欄を
    変えずに理由を出す。
- 予選勝者側最終マッチ後説明・予選敗者側最終マッチ後説明: それぞれ複数行の入力欄(空なら出さない
  旨の注記)、[保存]。

## 進行ルールの確認画面(`NoticeGate.tsx`)

- 空のとき: 「進行ルールが設定されていません。管理画面の『06 進行ルール・案内文』で設定して
  ください。」(今の「取得できていません」の文言を置き換える)。

## 設定の共有(008 の`SetupShareModal`・`SetupReceiveScreen`)

- 渡す設定に、進行ルールと2つの説明を入れる(research #5)。長すぎて QR に入らないときは QR を出さず
  リンクのコピーだけにして理由を出す。
- 受け取った端末は、初期設定の完了時に`Notice`として保存する。

## ブラケット(`BracketBoard.tsx`・`MatchCardEntry.tsx`・`global.css`)

- カードを2段の小さな形(高さ70px)にし、`ROW_HEIGHT`を 80 にする(research #6。先頭の対戦を囲む
  点線が隣のカードに掛からないよう 72 から広げた)。
- 押せないカードに理由の印(🔒・📺・⏳)を付け、押すと短い説明を出す(research #7)。
