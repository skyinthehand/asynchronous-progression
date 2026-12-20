import type { Notice } from "../../domain/entities/notice.js";
import { hasEmergencyContact } from "../../domain/rules/noticeValidation.js";
import { createStartggClient } from "../../infra/startgg/client.js";
import { fetchEventRules } from "../../infra/startgg/operations.js";
import {
  getNotice,
  getStartggConfig,
  saveNotice,
} from "../../infra/storage/adminRepository.js";

/**
 * 010-usability-signifiers(#3): 「Rules読込」ボタン用に、start.gg の対象
 * イベントの Rules 欄の本文を取得する(保存はしない。入力欄に入れるだけ)。
 * 以前は定期同期のたびに自動で取り込んで上書きしていたが、進行ルールは
 * 本ツールの設定で記入するものにしたため、取り込みはこのボタンだけにした。
 */
export async function fetchEventRulesBody(): Promise<string> {
  const config = await getStartggConfig();
  if (!config?.eventId || !config.syncToken) {
    throw new Error("対象のイベントまたはトークンが設定されていません。");
  }
  const client = createStartggClient(config.syncToken);
  return fetchEventRules(client, config.eventId);
}

/** 進行ルール・案内文のうち、保存するときに変える項目。 */
export interface NoticeSettingsInput {
  body?: string;
  winnersFinalMessage?: string;
  losersFinalMessage?: string;
}

/**
 * 010-usability-signifiers: 対象大会の進行ルール・案内文を保存する(管理画面・
 * 設定の受け取りから使う)。指定しなかった項目は今の値を保つ。緊急連絡先の
 * 有無は本文から導出し直す。
 */
export async function saveNoticeSettings(
  tournamentSlug: string,
  input: NoticeSettingsInput,
): Promise<Notice> {
  const existing = await getNotice(tournamentSlug);
  const body = input.body ?? existing?.body ?? "";
  return saveNotice({
    tournamentSlug,
    body,
    hasEmergencyContact: hasEmergencyContact(body),
    lastSyncedAt: new Date().toISOString(),
    winnersFinalMessage:
      input.winnersFinalMessage ?? existing?.winnersFinalMessage ?? "",
    losersFinalMessage:
      input.losersFinalMessage ?? existing?.losersFinalMessage ?? "",
  });
}
