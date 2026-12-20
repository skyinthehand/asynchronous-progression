# Data Model: 複数端末の初期設定をかんたんにする

保存形式(IndexedDB)の変更は無い。受け取った設定は、プールを選んだ時点で既存の
`startggConfig`に、通常の初期設定と同じ形で保存する。

## SetupShare(新規、保存しない)

渡す設定。URL のフラグメント(`#setup=`)に base64url(JSON)で載せる(research #1)。

```text
SetupShare {
  v: 1                    // 形式のバージョン(将来の変更に備える)
  token: string           // start.gg の開発者用トークン(1文字以上)
  tournamentSlug: string
  tournamentName: string
  eventId: string
  eventName: string
  phaseId: string
  phaseName: string
  expiresAt: string       // ISO 8601。共有の画面を開いた時刻+10分
}
```

- スキーマは zod で定義し、作るとき・受け取るときの両方で検証する(原則II)。
- 担当プール・対戦台・進行の記録は含めない(spec FR-002)。

## 受け取りの判定(新規の純粋関数)

```text
parseSetupShare(hash: string, now: Date) →
  | { kind: "none" }                       // #setup= が無い
  | { kind: "invalid" }                    // 符号化・JSON・スキーマのどれかで失敗
  | { kind: "expired"; share }             // now >= expiresAt
  | { kind: "ok"; share }
```

## 作る側(新規の純粋関数)

```text
createSetupShare(config, now: Date) → SetupShare   // expiresAt = now + 10分
encodeSetupShare(share) → string                   // base64url(JSON)
buildSetupUrl(baseUrl, share) → string             // baseUrl + "#setup=" + encode
buildShareText(share, url) → string                // research #6 の文面
```

- `createSetupShare`は、`startggConfig`にトークン・大会・イベント・フェーズ(名前を含む)が
  揃っているときだけ作れる。揃っていなければ「他の端末に設定を渡す」を出さない。
