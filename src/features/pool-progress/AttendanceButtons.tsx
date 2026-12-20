import type { Attendance, Entrant } from "../../domain/entities/entrant.js";

const ATTENDANCE_OPTIONS: { value: Attendance; label: string }[] = [
  { value: "PRESENT", label: "出席" },
  { value: "UNKNOWN", label: "未確認" },
  { value: "ABSENT", label: "欠席" },
];

interface AttendanceButtonsProps {
  entrant: Entrant;
  onRecordAttendance: (entrantId: string, attendance: Attendance) => void;
}

/** 出欠の選択。点呼の一覧(RollCallList)と「選手」タブで共通に使う。 */
export function AttendanceButtons({
  entrant,
  onRecordAttendance,
}: AttendanceButtonsProps) {
  return (
    <fieldset className="seg">
      <legend className="sr-only">{entrant.name} の出欠</legend>
      {ATTENDANCE_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={entrant.attendance === option.value}
          className={entrant.attendance === option.value ? "on" : ""}
          onClick={() => onRecordAttendance(entrant.id, option.value)}
        >
          {option.label}
        </button>
      ))}
    </fieldset>
  );
}
