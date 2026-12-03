import type { ManagedPoolOption } from "../../infra/startgg/operations.js";
import {
  getStartggConfig,
  saveStartggConfig,
} from "../../infra/storage/adminRepository.js";
import { ensurePoolFromOption } from "./poolBootstrap.js";

/**
 * FR-027: 初期化の最後に、選んだプールと定期同期用トークンを保存し、
 * 対象プールのPoolレコードを用意する。通常の初期設定(InitLogin)と、
 * 008-multi-device-setup の受け取り(SetupReceiveScreen)の両方で使う
 * (spec FR-005: 受け取った端末でも通常の初期設定と同じ処理にする)。
 * 1回目の同期(runSync)は呼び出し側で行う。
 */
export async function completeInitialSetup(
  option: ManagedPoolOption,
  token: string,
): Promise<void> {
  const existing = await getStartggConfig();
  await saveStartggConfig({
    tournamentSlug: option.tournamentSlug,
    eventId: option.eventId,
    phaseId: option.phaseId,
    poolId: option.poolId,
    syncToken: token,
    tokenUpdatedAt: new Date().toISOString(),
    adminPasswordHash: existing?.adminPasswordHash ?? null,
    tournamentName: option.tournamentName,
    eventName: option.eventName,
    phaseName: option.phaseName,
  });
  await ensurePoolFromOption(option);
}
