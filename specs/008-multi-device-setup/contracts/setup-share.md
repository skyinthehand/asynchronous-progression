# Contract: 設定の共有と受け取り

## 純粋関数(`src/domain/rules/setupShare.ts`、新規)

data-model.md の`createSetupShare`・`encodeSetupShare`・`buildSetupUrl`・`buildShareText`・
`parseSetupShare`。スキーマ`SetupShareSchema`は`src/domain/schemas/setupShare.ts`(新規)。

- base64url は UTF-8 のバイト列を符号化する(日本語の名前を含むため)。
- `parseSetupShare`はフラグメントの`setup=`以外の部分は無視する。例外を投げない。

## 共有の画面(`src/features/admin/SetupShareModal.tsx`、新規)

- 開く場所: 管理画面「01 初期化」(`InitLogin.tsx`)。端末が設定済み(`createSetupShare`が
  作れる)のときだけ「他の端末に設定を渡す」ボタンを出す。
- 開いた時点で`createSetupShare(config, new Date())`を作り、閉じたら破棄する(spec FR-008)。
- 表示:
  - 見出し「他の端末に設定を渡す」
  - 有効期限の帯(警告色): 「⏱ この QR コード・リンクは {HH:MM} まで(10分間)有効です。
    残り {M分SS秒}」。1秒ごとに更新する(spec FR-009a)。
  - QR コード(SVG、`qrcode-generator`、誤り訂正 M)と、「受け取る端末のカメラで読み取って
    ください」。
  - 「リンクをコピー」: research #6 の文面をクリップボードへ。成功したら「コピーしました
    (有効期限つき)」。失敗したら同じ文面を読み取り専用の欄に出す(spec FR-009b)。
  - 渡す内容の説明: 「トークンと大会・イベント・フェーズを渡します。担当するプールは受け取った
    端末で選びます。」
- 期限切れ: QR とリンクのコピーを消し、「有効期限が切れました」と「表示し直す」(新しい期限で
  作り直す)を出す。

## 受け取り(`src/features/admin/SetupReceiveScreen.tsx`、新規)

- `App.tsx`で、起動時に`parseSetupShare(location.hash, new Date())`を1回だけ行い、`none`以外
  なら`history.replaceState`でフラグメントを消してから、`NoticeGate`より前に受け取りの画面を
  出す。
- `invalid`: 「設定を読み取れませんでした。設定済みの端末でもう一度表示してください。」と
  「通常の初期設定に進む」(閉じて通常の画面へ)。
- `expired`: 「この設定の共有は有効期限が切れています。設定済みの端末で表示し直してください。」
  と「閉じる」。端末の設定は変えない。
- `ok`:
  1. 端末が既に設定済み(`startggConfig.poolId`がある)なら、「この端末は既に {大会名} の
     {プール} で設定されています。受け取った設定で上書きしますか?」と「上書きする」「やめる」。
     やめたら何も変えずに閉じる(spec FR-006)。
  2. 見出し「受け取った設定」と大会・イベント・フェーズの名前を出し、`TournamentDrillDown`に
     `token`と`initialSelection`(受け取った大会・イベント・フェーズ)を渡してプール一覧を出す。
  3. プールを選んだら`completeInitialSetup(option, token)`(`InitLogin`から切り出す共通関数:
     `startggConfig`の保存・`ensurePoolFromOption`・`runSync`)を呼び、受け取りの画面を閉じる。
  4. トークンが使えない(プール一覧の取得で認証エラー)場合は`TournamentDrillDown`のエラー表示が
     出る。端末の設定は変えない(spec FR-007)。

## `TournamentDrillDown.tsx`の変更

- 任意の props `initialSelection?: RecentSelection`を足す。渡されたときは、設定から読む直近の
  選択の代わりにそれを使う(「大会・イベントを変更」で最初から選び直せるのは既存どおり)。
