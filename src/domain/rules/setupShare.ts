import type { Notice } from "../schemas/notice.js";
import { type SetupShare, SetupShareSchema } from "../schemas/setupShare.js";
import type { StartggIntegrationConfig } from "../schemas/startggConfig.js";

/**
 * 008-multi-device-setup: 他の端末へ渡す設定の作成・符号化・読み取り
 * (contracts/setup-share.md)。通信も保存もしない純粋関数。
 */

/** 有効期限: 共有の画面を開いてから10分(spec FR-009)。 */
export const SETUP_SHARE_TTL_MS = 10 * 60 * 1000;

const HASH_KEY = "setup";

/**
 * 端末の設定から渡す設定を作る。トークンと大会・イベント・フェーズ
 * (名前を含む)が揃っていなければ null(「他の端末に設定を渡す」を出さない)。
 */
export function createSetupShare(
  config: StartggIntegrationConfig | null | undefined,
  now: Date,
  notice?: Notice | null,
): SetupShare | null {
  if (
    !config?.syncToken ||
    !config.tournamentSlug ||
    !config.tournamentName ||
    !config.eventId ||
    !config.eventName ||
    !config.phaseId ||
    !config.phaseName
  ) {
    return null;
  }
  return SetupShareSchema.parse({
    v: 1,
    token: config.syncToken,
    tournamentSlug: config.tournamentSlug,
    tournamentName: config.tournamentName,
    eventId: config.eventId,
    eventName: config.eventName,
    phaseId: config.phaseId,
    phaseName: config.phaseName,
    expiresAt: new Date(now.getTime() + SETUP_SHARE_TTL_MS).toISOString(),
    // 010-usability-signifiers: 進行ルールと、予選の最後の対戦の説明も渡す。
    ...(notice
      ? {
          rules: notice.body,
          winnersFinalMessage: notice.winnersFinalMessage,
          losersFinalMessage: notice.losersFinalMessage,
        }
      : {}),
  });
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function fromBase64Url(encoded: string): string {
  const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

/** 渡す設定を、URLに載せる文字列(UTF-8のJSONをbase64url)にする。 */
export function encodeSetupShare(share: SetupShare): string {
  return toBase64Url(JSON.stringify(SetupShareSchema.parse(share)));
}

/**
 * 受け取り用のURL。フラグメント(`#`以降)はブラウザがサーバーへ送らない
 * ため、トークンが本ツールの提供元に届かない(spec FR-010、research #1)。
 */
export function buildSetupUrl(baseUrl: string, share: SetupShare): string {
  const withoutHash = baseUrl.split("#")[0] ?? baseUrl;
  return `${withoutHash}#${HASH_KEY}=${encodeSetupShare(share)}`;
}

/** 期限の時刻(端末のローカル時刻、HH:MM)。 */
export function formatExpiryTime(share: SetupShare): string {
  const expiresAt = new Date(share.expiresAt);
  const hours = String(expiresAt.getHours()).padStart(2, "0");
  const minutes = String(expiresAt.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

/**
 * リンクをコピーするときの文面(spec FR-009b、research #6)。チャット等に
 * 貼った相手にも有効期限が伝わるよう、期限の説明を添える。
 */
export function buildShareText(share: SetupShare, url: string): string {
  return [
    `予選プール進行ツールの設定(大会: ${share.tournamentName} / ${share.eventName} / ${share.phaseName})`,
    `このリンクは ${formatExpiryTime(share)} まで(10分間)有効です。`,
    url,
  ].join("\n");
}

export type SetupShareParseResult =
  | { kind: "none" }
  | { kind: "invalid" }
  | { kind: "expired"; share: SetupShare }
  | { kind: "ok"; share: SetupShare };

/**
 * URLのフラグメントから渡された設定を読み取る。例外は投げない。
 * `setup=`以外の値は無視する。
 */
export function parseSetupShare(
  hash: string,
  now: Date,
): SetupShareParseResult {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const encoded = params.get(HASH_KEY);
  if (encoded === null) return { kind: "none" };
  let share: SetupShare;
  try {
    const parsed = SetupShareSchema.safeParse(
      JSON.parse(fromBase64Url(encoded)),
    );
    if (!parsed.success) return { kind: "invalid" };
    share = parsed.data;
  } catch {
    return { kind: "invalid" };
  }
  if (now.getTime() >= new Date(share.expiresAt).getTime()) {
    return { kind: "expired", share };
  }
  return { kind: "ok", share };
}
