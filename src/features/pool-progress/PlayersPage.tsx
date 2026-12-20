import { useState } from "react";
import type { Attendance, Entrant } from "../../domain/entities/entrant.js";
import type { MatchCard } from "../../domain/entities/matchCard.js";
import { formatAwayStartedAt } from "../../domain/rules/awayPeriodFormat.js";
import {
  currentAwayPeriod,
  isEntrantAway,
} from "../../domain/rules/awayStatus.js";
import { computePoolFinished } from "../../domain/rules/poolFinished.js";
import { AttendanceButtons } from "./AttendanceButtons.js";

interface PlayersPageProps {
  entrants: Entrant[];
  matchCards: MatchCard[];
  nextCardIds: Set<string>;
  onRecordAttendance: (entrantId: string, attendance: Attendance) => void;
  onStartAwayPeriod: (entrantId: string, reason: string | null) => void;
  onEndAwayPeriod: (entrantId: string) => void;
}

/**
 * 選手の今の状態。プール終了・対戦中・呼び出し中・次に呼び出し・次戦待ち・
 * 待機を、対戦カードと次戦候補から導出する。
 */
function statusText(
  entrant: Entrant,
  matchCards: MatchCard[],
  nextCardIds: Set<string>,
): string {
  if (computePoolFinished(entrant.id, matchCards)) return "予選終了";
  const myCards = matchCards.filter(
    (card) => card.entrant1Id === entrant.id || card.entrant2Id === entrant.id,
  );
  const live = myCards.find((card) => card.status === "IN_PROGRESS");
  if (live) return `対戦中 · 卓 ${live.tableNumber ?? "—"}`;
  const called = myCards.find((card) => card.status === "CALLED");
  if (called) return `呼び出し中 · 卓 ${called.tableNumber ?? "—"}`;
  const next = myCards.find((card) => nextCardIds.has(card.id));
  if (next) return `次に呼び出し · ${next.identifier}`;
  const ready = myCards.find(
    (card) =>
      card.status === "NOT_STARTED" && card.entrant1Id && card.entrant2Id,
  );
  return ready ? `次戦 ${ready.identifier}` : "待機";
}

/** 点呼・離席。出欠と離席を1人1行にまとめた画面。 */
export function PlayersPage({
  entrants,
  matchCards,
  nextCardIds,
  onRecordAttendance,
  onStartAwayPeriod,
  onEndAwayPeriod,
}: PlayersPageProps) {
  const [awayReason, setAwayReason] = useState("");

  return (
    <div className="players-page">
      <label className="players-page-away-reason">
        離席理由(任意)
        <input
          value={awayReason}
          onChange={(event) => setAwayReason(event.target.value)}
          placeholder="例: トイレ"
        />
      </label>
      <ul aria-label="選手一覧">
        {entrants.map((entrant) => {
          const away = currentAwayPeriod(entrant);
          return (
            <li
              key={entrant.id}
              className={entrant.attendance === "UNKNOWN" ? "unknown" : ""}
            >
              <div className="players-page-name">
                <strong>{entrant.name}</strong>
                <span>{statusText(entrant, matchCards, nextCardIds)}</span>
                {away && (
                  <span className="away-started-at">
                    ({formatAwayStartedAt(away.startedAt)}〜
                    {away.reason && `・${away.reason}`})
                  </span>
                )}
              </div>
              <AttendanceButtons
                entrant={entrant}
                onRecordAttendance={onRecordAttendance}
              />
              {isEntrantAway(entrant) ? (
                <button
                  type="button"
                  className="btn-danger players-page-away"
                  onClick={() => onEndAwayPeriod(entrant.id)}
                >
                  離席中 · 戻った
                </button>
              ) : (
                <button
                  type="button"
                  className="players-page-away"
                  onClick={() =>
                    onStartAwayPeriod(entrant.id, awayReason.trim() || null)
                  }
                >
                  離席する
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
