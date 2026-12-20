/**
 * 007-add-station-from-picker: 対戦台を追加するときの判定(data-model.md
 * 「StationAdditionPlan」)。start.ggとの通信は行わない純粋関数で、通信と
 * 組み合わせる処理は features/stations/addStation.ts が受け持つ。
 */

/** 判定に使う、start.gg上の対戦台(infra層のStationOptionと同じ形)。 */
export interface StationRef {
  stationId: string;
  number: string;
}

export type StationAdditionPlan =
  /** 1以上の整数でない。 */
  | { kind: "invalid"; message: string }
  /** プールの対戦台に既にある。 */
  | { kind: "already-in-pool"; message: string }
  /** start.ggに登録済みで、プールにはまだ無い。登録せずにプールへ加える。 */
  | { kind: "use-existing"; tableNumber: string; stationId: string }
  /** start.ggに無い。登録してからプールへ加える。 */
  | { kind: "create"; tableNumber: string; number: number }
  /**
   * start.ggの対戦台一覧を取れなかった(電波が無い等)。登録済みかどうかは
   * 分からないため、未登録としてプールへ加え、同期で確かめる(research #3)。
   */
  | { kind: "unknown"; tableNumber: string; number: number };

/**
 * 対戦台の番号として受け付ける値(1以上の整数)なら数値を返す。前後の
 * 空白は無視する。`"03"`のような先頭の0は許し、`3`として扱う。
 */
export function parseStationNumber(input: string): number | null {
  const trimmed = input.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value < 1) return null;
  return value;
}

/**
 * 番号の初期値(spec FR-002)。整数として読める番号の最大値+1、1つも
 * 無ければ1。読めない番号は無視する。
 */
export function suggestNextStationNumber(numbers: string[]): string {
  let max = 0;
  for (const number of numbers) {
    const value = parseStationNumber(number);
    if (value !== null && value > max) max = value;
  }
  return String(max + 1);
}

interface PlanStationAdditionParams {
  input: string;
  /** 最新のstart.gg上の対戦台一覧。取れなかった場合はnull。 */
  stations: StationRef[] | null;
  /** プールの対戦台(Pool.tableNumbers)。 */
  poolTableNumbers: string[];
}

/**
 * 判定順は invalid → already-in-pool → use-existing → create
 * (一覧が無ければ unknown)。番号は整数に正規化して比べる。
 */
export function planStationAddition({
  input,
  stations,
  poolTableNumbers,
}: PlanStationAdditionParams): StationAdditionPlan {
  const number = parseStationNumber(input);
  if (number === null) {
    return {
      kind: "invalid",
      message: "対戦台の番号は1以上の整数で入力してください。",
    };
  }
  if (
    poolTableNumbers.some((existing) => parseStationNumber(existing) === number)
  ) {
    return {
      kind: "already-in-pool",
      message: `対戦台 ${number} はこのプールに既にあります。`,
    };
  }
  if (stations === null) {
    return { kind: "unknown", tableNumber: String(number), number };
  }
  const existing = stations.find(
    (station) => parseStationNumber(station.number) === number,
  );
  if (existing) {
    return {
      kind: "use-existing",
      tableNumber: existing.number,
      stationId: existing.stationId,
    };
  }
  return { kind: "create", tableNumber: String(number), number };
}
