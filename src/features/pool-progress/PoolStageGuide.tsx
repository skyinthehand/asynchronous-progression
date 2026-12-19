import { useState } from "react";
import { NoticeMarkdown } from "../../components/index.js";
import type { PoolStage } from "../../domain/rules/poolStage.js";
import { useNotice } from "../notice/useNotice.js";

interface PoolStageGuideProps {
  stage: PoolStage;
  /** 出欠が未確認の選手の人数(点呼の段階の案内に出す)。 */
  unknownAttendanceCount: number;
  /** 今すぐ呼び出せる対戦があるか。 */
  canCallNext: boolean;
  onOpenRollCall: () => void;
  onOpenBracket: () => void;
  onNoticeExplained: () => void;
  onSkipToProgress: () => void;
}

const STEPS: { stage: PoolStage; label: string }[] = [
  { stage: "ROLL_CALL", label: "点呼" },
  { stage: "BRIEFING", label: "注意事項の説明" },
  { stage: "PROGRESS", label: "進行" },
];

/**
 * 010-usability-signifiers(#7): プールの画面の上部に出す段階の帯
 * (contracts/ui.md「段階の帯」)。今の段階を強調し、その段階でやることと、
 * その画面を開くボタンを1つ示す。案内は強制せず、各段階はいつでも開ける
 * (spec FR-001〜FR-003)。
 */
export function PoolStageGuide({
  stage,
  unknownAttendanceCount,
  canCallNext,
  onOpenRollCall,
  onOpenBracket,
  onNoticeExplained,
  onSkipToProgress,
}: PoolStageGuideProps) {
  const { notice } = useNotice();
  const [noticeOpen, setNoticeOpen] = useState(false);
  const showNotice = noticeOpen || stage === "BRIEFING";

  function openStep(target: PoolStage) {
    if (target === "ROLL_CALL") onOpenRollCall();
    else if (target === "BRIEFING") setNoticeOpen((open) => !open);
    else onOpenBracket();
  }

  return (
    <section aria-label="進行の段階" className="pool-stage-guide no-print">
      <ol className="pool-stage-steps">
        {STEPS.map((step, index) => (
          <li key={step.stage}>
            <button
              type="button"
              aria-current={step.stage === stage ? "step" : undefined}
              className={[
                "pool-stage-step",
                step.stage === stage ? "current" : "",
                STEPS.findIndex((s) => s.stage === stage) > index ? "done" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              onClick={() => openStep(step.stage)}
            >
              <span className="pool-stage-num">{index + 1}</span>
              {step.label}
            </button>
          </li>
        ))}
      </ol>

      <div className="pool-stage-todo">
        {stage === "ROLL_CALL" && (
          <>
            <p>
              <strong>点呼:</strong> 全員の出欠を付けてください(未確認{" "}
              {unknownAttendanceCount} 人)。
            </p>
            <div className="pool-stage-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={onOpenRollCall}
              >
                点呼をする
              </button>
              <button
                type="button"
                className="btn-link"
                onClick={onSkipToProgress}
              >
                とばして進行する
              </button>
            </div>
          </>
        )}
        {stage === "BRIEFING" && (
          <>
            <p>
              <strong>注意事項の説明:</strong>{" "}
              選手に注意事項を説明してください。説明し終えたら「説明しました」を押します。
            </p>
            <div className="pool-stage-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={onNoticeExplained}
              >
                説明しました
              </button>
              <button
                type="button"
                className="btn-link"
                onClick={onSkipToProgress}
              >
                とばして進行する
              </button>
            </div>
          </>
        )}
        {stage === "PROGRESS" && (
          // 呼び出しのボタンはすぐ下の「次の対戦」にあるため、ここでは
          // 同じボタンを重ねて出さず、そこを指す案内にする。
          <p>
            <strong>進行:</strong>{" "}
            {canCallNext
              ? "下の「次の対戦」の「卓を選んで呼び出す」で、空いている卓に対戦を呼びましょう。"
              : "進行中の対戦の結果を待っています。終わった対戦をタップして結果を入力してください。"}
          </p>
        )}
      </div>

      {showNotice && (
        <div className="pool-stage-notice" aria-label="注意事項">
          {notice?.body ? (
            <NoticeMarkdown text={notice.body} />
          ) : (
            <p>
              進行ルールが設定されていません。管理画面の「06
              進行ルール・案内文」で設定してください。
            </p>
          )}
        </div>
      )}
    </section>
  );
}
