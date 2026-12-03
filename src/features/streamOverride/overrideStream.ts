import type { GraphQLClient } from "graphql-request";
import type { MatchCard } from "../../domain/entities/matchCard.js";
import { parseStationNumber } from "../../domain/rules/stationAddition.js";
import {
  assignStationToSet,
  fetchPoolDetail,
  fetchStationList,
} from "../../infra/startgg/operations.js";
import {
  getMatchCardsByPool,
  saveMatchCard,
} from "../../infra/storage/matchCardRepository.js";

/**
 * 006-stream-unassign-for-result: 配信台を対戦台で上書きした結果
 * (data-model.md「上書きの結果」)。
 */
export type StreamOverrideResult =
  /** start.ggで対戦台を割り当てられた。配信ロックを解除した。 */
  | { kind: "overridden"; card: MatchCard }
  /** start.gg側で既に結果が確定していた。上書きせず、同期で取り込む。 */
  | { kind: "already-completed" }
  /** 対戦台の割り当てに失敗した。配信ロックを維持する。 */
  | { kind: "failed"; message: string }
  /** トークンが無い・start.ggにつながらない等で、上書きを試せなかった。 */
  | { kind: "unavailable"; message: string };

interface OverrideStreamParams {
  client: GraphQLClient | null;
  poolId: string;
  tournamentSlug: string | null;
  card: MatchCard;
  tableNumber: string;
}

const UNREACHABLE_MESSAGE =
  "start.ggにつながらないため、配信台を外せません。電波のある場所でもう一度お試しください。";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * 配信台で進める予定だった対戦に、start.gg上で対戦台を割り当てて、対戦台
 * での進行に切り替える(contracts/stream-override.md「上書きの処理」)。
 * start.ggで割り当てに成功したときだけ、上書きの記録を付けて保存する
 * (spec FR-004/FR-005: ローカルだけでロックを外さない)。
 */
export async function overrideStream({
  client,
  poolId,
  tournamentSlug,
  card,
  tableNumber,
}: OverrideStreamParams): Promise<StreamOverrideResult> {
  if (!client || !tournamentSlug) {
    return {
      kind: "unavailable",
      message: "start.ggのトークンまたは大会が設定されていません。",
    };
  }

  let stationId: string;
  try {
    const list = await fetchStationList(client, tournamentSlug);
    const target = parseStationNumber(tableNumber);
    const station = list.stations.find(
      (candidate) =>
        candidate.number === tableNumber ||
        (target !== null && parseStationNumber(candidate.number) === target),
    );
    if (!station) {
      return {
        kind: "failed",
        message: `start.ggに対戦台 ${tableNumber} が見つかりません。`,
      };
    }
    stationId = station.stationId;
  } catch {
    return { kind: "unavailable", message: UNREACHABLE_MESSAGE };
  }

  // spec FR-008: start.gg側(配信側)で既に結果が入っていれば上書きしない。
  // あわせて、上書きの記録に残す配信のIDを最新の値で得る(このツールの
  // 更新前に同期したカードは streamId を持っていないため)。
  let remoteStream: { isStreamed: boolean; streamId: string | null } = {
    isStreamed: card.isStreamed,
    streamId: card.streamId ?? null,
  };
  try {
    const detail = await fetchPoolDetail(client, poolId);
    const remote = detail.matchCards.find(
      (candidate) => candidate.id === card.id,
    );
    if (remote?.status === "COMPLETED") {
      return { kind: "already-completed" };
    }
    if (remote) {
      remoteStream = {
        isStreamed: remote.isStreamed,
        streamId: remote.streamId ?? null,
      };
    }
  } catch {
    return { kind: "unavailable", message: UNREACHABLE_MESSAGE };
  }

  try {
    await assignStationToSet(client, card.id, stationId);
  } catch (error) {
    return {
      kind: "failed",
      message: `対戦台を割り当てられませんでした: ${errorMessage(error)}`,
    };
  }

  // 割り当て中に同期等でカードが更新されている可能性があるため読み直す。
  const latest =
    (await getMatchCardsByPool(poolId)).find(
      (candidate) => candidate.id === card.id,
    ) ?? card;
  const updated: MatchCard = {
    ...latest,
    tableNumber,
    // start.ggへは送信済みのため、同期での再送は不要。
    tableLocalOnly: false,
    isStreamed: remoteStream.isStreamed,
    streamId: remoteStream.streamId,
    // start.gg側の配信が既に外れていれば、記録は不要(通常の対戦になる)。
    streamOverride:
      remoteStream.isStreamed && remoteStream.streamId !== null
        ? {
            streamId: remoteStream.streamId,
            overriddenAt: new Date().toISOString(),
          }
        : null,
  };
  await saveMatchCard(updated);
  return { kind: "overridden", card: updated };
}
