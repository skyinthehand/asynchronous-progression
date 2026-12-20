import type { Pool } from "../../domain/entities/pool.js";
import { StaffAssignmentPanel } from "./StaffAssignmentPanel.js";

interface PoolInfoPageProps {
  pool: Pool | null;
  freeTableCount: number;
  onRecordStaffAssignment: (staffName: string) => void;
}

const BRACKET_TYPE_LABEL: Record<Pool["bracketType"], string> = {
  SINGLE_ELIMINATION: "シングルエリミ",
  DOUBLE_ELIMINATION: "ダブルエリミ",
  ROUND_ROBIN: "総当り",
  OTHER: "その他",
};

/** プール情報・担当者。進行中にはほとんど見ないため、メニューから開く。 */
export function PoolInfoPage({
  pool,
  freeTableCount,
  onRecordStaffAssignment,
}: PoolInfoPageProps) {
  // いずれかが未取得(null)の場合はその部分を省く(古いレコード等で空の
  // ことがあるため)。
  const tournament = [pool?.tournamentName, pool?.eventName, pool?.phaseName]
    .filter(Boolean)
    .join(" / ");
  const tableCount = pool?.tableNumbers.length ?? 0;
  const rows = [
    ["大会", tournament || "—"],
    ["クラス", pool?.className ?? "—"],
    ["形式", pool ? BRACKET_TYPE_LABEL[pool.bracketType] : "—"],
    ["空き卓", tableCount > 0 ? `${freeTableCount} / ${tableCount}` : "—"],
  ];

  return (
    <div className="pool-info">
      <dl>
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <StaffAssignmentPanel
        pool={pool}
        onRecordStaffAssignment={onRecordStaffAssignment}
      />
    </div>
  );
}
