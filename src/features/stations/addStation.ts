import type { GraphQLClient } from "graphql-request";
import type { Pool } from "../../domain/entities/pool.js";
import {
  planStationAddition,
  suggestNextStationNumber,
} from "../../domain/rules/stationAddition.js";
import {
  type StationOption,
  createStation,
  fetchStationList,
} from "../../infra/startgg/operations.js";

/**
 * 007-add-station-from-picker: 対戦台の追加の結果
 * (contracts/startgg-upsert-station.md「追加処理の流れ」)。
 */
export type AddStationResult =
  | { kind: "invalid"; message: string }
  | { kind: "already-in-pool"; message: string }
  | {
      kind: "added";
      tableNumber: string;
      /**
       * created: start.ggに新しく登録した / existing: start.ggに既にあった /
       * pending: start.ggにつながらない等で登録できず、未登録としてプールに
       * 加える(同期で登録する、research #3)。
       */
      registration: "created" | "existing" | "pending";
      /** pending になった理由(エラー内容など)。 */
      reason?: string;
    };

interface AddStationParams {
  /** トークンが無い場合はnull(その場合は未登録として加える)。 */
  client: GraphQLClient | null;
  tournamentSlug: string | null;
  input: string;
  poolTableNumbers: string[];
}

/**
 * 最後に取得できたstart.ggの対戦台一覧(電波が無いときの番号の初期値に
 * 使う、research #5)。メモリ上に持つだけで保存はしない。
 */
let lastKnownStations: StationOption[] | null = null;

/** テスト用: メモリ上の一覧を消す。 */
export function resetLastKnownStationsForTest(): void {
  lastKnownStations = null;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * 入力された番号の対戦台を追加する。入力の検証とプールでの重複は
 * start.ggに問い合わせずに判定し(電波が無くても即座に分かる)、それ以外は
 * start.ggの最新の一覧で登録済みかを確かめ、無ければ登録する。start.ggに
 * つながらない・失敗した場合は、理由を添えて pending を返す。
 *
 * プールへの保存は行わない(呼び出し側が applyAddedStation で行う)。
 */
export async function addStation({
  client,
  tournamentSlug,
  input,
  poolTableNumbers,
}: AddStationParams): Promise<AddStationResult> {
  const offlinePlan = planStationAddition({
    input,
    stations: null,
    poolTableNumbers,
  });
  if (
    offlinePlan.kind === "invalid" ||
    offlinePlan.kind === "already-in-pool"
  ) {
    return offlinePlan;
  }
  if (offlinePlan.kind !== "unknown") {
    // stations: null のときは invalid / already-in-pool / unknown のみ。
    throw new Error("unreachable");
  }
  const pending = (reason: string): AddStationResult => ({
    kind: "added",
    tableNumber: offlinePlan.tableNumber,
    registration: "pending",
    reason,
  });

  if (!client || !tournamentSlug) {
    return pending("start.ggのトークンまたは大会が設定されていません。");
  }

  let list: Awaited<ReturnType<typeof fetchStationList>>;
  try {
    list = await fetchStationList(client, tournamentSlug);
  } catch (error) {
    return pending(errorMessage(error));
  }
  lastKnownStations = list.stations;
  if (list.truncated) {
    return pending(
      "start.ggの対戦台が多すぎるため、登録済みかどうかを確認できません。",
    );
  }

  const plan = planStationAddition({
    input,
    stations: list.stations,
    poolTableNumbers,
  });
  switch (plan.kind) {
    case "use-existing":
      return {
        kind: "added",
        tableNumber: plan.tableNumber,
        registration: "existing",
      };
    case "create":
      try {
        const created = await createStation(
          client,
          list.tournamentId,
          plan.number,
        );
        lastKnownStations = [...list.stations, created];
        return {
          kind: "added",
          tableNumber: plan.tableNumber,
          registration: "created",
        };
      } catch (error) {
        return pending(errorMessage(error));
      }
    default:
      // 一覧があるため invalid / already-in-pool / unknown にはならない
      // (前段で判定済み)。
      return pending("対戦台の追加を判定できませんでした。");
  }
}

interface SuggestStationNumberParams {
  client: GraphQLClient | null;
  tournamentSlug: string | null;
  poolTableNumbers: string[];
}

/**
 * 番号の初期値(spec FR-002、research #5)。最新の一覧を取れればそこから、
 * 取れなければ最後に取得できた一覧、それも無ければプールの対戦台から出す。
 * 一覧が取れなかった場合でも、プールの対戦台より小さい値にはしない。
 */
export async function suggestStationNumberForInput({
  client,
  tournamentSlug,
  poolTableNumbers,
}: SuggestStationNumberParams): Promise<string> {
  if (client && tournamentSlug) {
    try {
      const list = await fetchStationList(client, tournamentSlug);
      lastKnownStations = list.stations;
    } catch {
      // 電波が無い等。下の代わりの計算を使う。
    }
  }
  const known = lastKnownStations?.map((station) => station.number) ?? [];
  return suggestNextStationNumber([...known, ...poolTableNumbers]);
}

/**
 * 追加の結果をプールに反映した新しいPoolを返す(保存は呼び出し側)。
 * added 以外ならそのまま返す。既にある番号は重複して加えない。
 */
export function applyAddedStation(pool: Pool, result: AddStationResult): Pool {
  if (result.kind !== "added") return pool;
  const tableNumbers = pool.tableNumbers.includes(result.tableNumber)
    ? pool.tableNumbers
    : [...pool.tableNumbers, result.tableNumber];
  const pendingStationNumbers =
    result.registration === "pending" &&
    !pool.pendingStationNumbers.includes(result.tableNumber)
      ? [...pool.pendingStationNumbers, result.tableNumber]
      : pool.pendingStationNumbers;
  return { ...pool, tableNumbers, pendingStationNumbers };
}
