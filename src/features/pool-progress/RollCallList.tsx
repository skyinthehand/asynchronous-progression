import type { Attendance, Entrant } from "../../domain/entities/entrant.js";
import { AttendanceButtons } from "./AttendanceButtons.js";

interface RollCallListProps {
  entrants: Entrant[];
  onRecordAttendance: (entrantId: string, attendance: Attendance) => void;
  onRecordAllPresent: () => void;
}

/**
 * 010-usability-signifiers(#7): 点呼の段階で出す、出欠だけの画面。全員の
 * 出欠が付くと自動で次の段階(注意事項の説明)に進む。「全員出席にする」は
 * 未確認の選手だけを出席にし、先に付けた欠席は残す。
 */
export function RollCallList({
  entrants,
  onRecordAttendance,
  onRecordAllPresent,
}: RollCallListProps) {
  const unknownCount = entrants.filter(
    (entrant) => entrant.attendance === "UNKNOWN",
  ).length;

  return (
    <div className="roll-call">
      <div className="roll-call-head">
        <h2>点呼</h2>
        <span>
          未確認 <strong>{unknownCount}</strong> 人
        </span>
      </div>
      <button
        type="button"
        className="btn-primary roll-call-all"
        onClick={onRecordAllPresent}
      >
        全員出席にする
      </button>
      <ul className="roll-call-list" aria-label="点呼">
        {entrants.map((entrant) => (
          <li
            key={entrant.id}
            className={entrant.attendance === "UNKNOWN" ? "unknown" : ""}
          >
            <span className="roll-call-name">{entrant.name}</span>
            <AttendanceButtons
              entrant={entrant}
              onRecordAttendance={onRecordAttendance}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
