import { NoticeMarkdown } from "../../components/index.js";
import type { Notice } from "../../domain/entities/notice.js";

interface NoticePageProps {
  notice: Notice | null;
  /** 渡されたとき(説明の段階)だけ、見出しと「説明しました」を出す。 */
  onExplained?: () => void;
}

/** 010-usability-signifiers(#7): 注意事項・進行ルールの本文。 */
export function NoticePage({ notice, onExplained }: NoticePageProps) {
  return (
    <div className="notice-page">
      {onExplained && <h2>選手に注意事項を説明してください</h2>}
      {notice?.body ? (
        <NoticeMarkdown text={notice.body} />
      ) : (
        <p>
          進行ルールが設定されていません。管理画面の「06
          進行ルール・案内文」で設定してください。
        </p>
      )}
      {onExplained && (
        <button
          type="button"
          className="btn-primary notice-page-explained"
          onClick={onExplained}
        >
          説明しました
        </button>
      )}
    </div>
  );
}
