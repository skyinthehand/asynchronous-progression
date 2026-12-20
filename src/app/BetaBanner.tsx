/**
 * ユーザーフィードバック(2026-11-09): 開発版として一時的に公開するため、
 * β版であることをどの画面(進行ルールの確認を含む)でも
 * 分かるように示す。正式版にするときは、この部品(App.tsxの<BetaBanner />)
 * とindex.htmlの<title>の「【β2版】」を外す。
 * 次の試験版では番号を進める(β3版、package.jsonのversionは0.3.0)。
 */
export function BetaBanner() {
  return (
    <div className="beta-banner no-print" role="note">
      <span className="beta-banner-badge">β2版</span>
      <span>
        開発中の試験版です。動作が変わったり不具合があったりする場合があります。
      </span>
    </div>
  );
}
