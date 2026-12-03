import { describe, expect, it } from "vitest";
import {
  SETUP_SHARE_TTL_MS,
  buildSetupUrl,
  buildShareText,
  createSetupShare,
  encodeSetupShare,
  formatExpiryTime,
  parseSetupShare,
} from "../../../../src/domain/rules/setupShare.js";
import { StartggIntegrationConfigSchema } from "../../../../src/domain/schemas/startggConfig.js";

const config = StartggIntegrationConfigSchema.parse({
  tournamentSlug: "smash-party-252",
  eventId: "1481004",
  phaseId: "2102741",
  poolId: "3068283",
  syncToken: "token-abc",
  tokenUpdatedAt: null,
  tournamentName: "スマパ#252",
  eventName: "シングルス",
  phaseName: "予選",
});

const now = new Date("2026-12-03T10:00:00.000Z");

/** UTF-8 を含む任意の値を base64url にする(スキーマ違反の内容を作るため)。 */
function encodeRaw(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function hashOf(url: string): string {
  return url.slice(url.indexOf("#"));
}

describe("createSetupShare", () => {
  it("copies the token, tournament, event and phase and expires in 10 minutes", () => {
    const share = createSetupShare(config, now);
    expect(share).toEqual({
      v: 1,
      token: "token-abc",
      tournamentSlug: "smash-party-252",
      tournamentName: "スマパ#252",
      eventId: "1481004",
      eventName: "シングルス",
      phaseId: "2102741",
      phaseName: "予選",
      expiresAt: new Date(now.getTime() + SETUP_SHARE_TTL_MS).toISOString(),
    });
    expect(share).not.toHaveProperty("poolId");
  });

  it("returns null when a required value is missing", () => {
    expect(createSetupShare({ ...config, syncToken: null }, now)).toBeNull();
    expect(createSetupShare({ ...config, phaseName: null }, now)).toBeNull();
    expect(createSetupShare(null, now)).toBeNull();
  });
});

describe("parseSetupShare", () => {
  const share = createSetupShare(config, now);
  if (!share) throw new Error("share not created");
  const url = buildSetupUrl("https://example.test/app/", share);

  it("round-trips through the URL, including Japanese names", () => {
    expect(url.startsWith("https://example.test/app/#setup=")).toBe(true);
    expect(parseSetupShare(hashOf(url), now)).toEqual({ kind: "ok", share });
  });

  it("returns none without a setup value", () => {
    expect(parseSetupShare("", now)).toEqual({ kind: "none" });
    expect(parseSetupShare("#foo=1", now)).toEqual({ kind: "none" });
  });

  it("ignores other values in the hash", () => {
    expect(
      parseSetupShare(`#foo=1&setup=${encodeSetupShare(share)}`, now).kind,
    ).toBe("ok");
  });

  it("returns invalid for broken or schema-violating values", () => {
    expect(parseSetupShare("#setup=%%%", now)).toEqual({ kind: "invalid" });
    expect(parseSetupShare(`#setup=${btoa("not json")}`, now)).toEqual({
      kind: "invalid",
    });
    expect(
      parseSetupShare(`#setup=${encodeRaw({ ...share, v: 2 })}`, now),
    ).toEqual({ kind: "invalid" });
    expect(
      parseSetupShare(`#setup=${encodeRaw({ ...share, token: "" })}`, now),
    ).toEqual({
      kind: "invalid",
    });
  });

  it("returns expired at or after the expiry", () => {
    const later = new Date(now.getTime() + SETUP_SHARE_TTL_MS);
    expect(parseSetupShare(hashOf(url), later)).toEqual({
      kind: "expired",
      share,
    });
    const justBefore = new Date(now.getTime() + SETUP_SHARE_TTL_MS - 1);
    expect(parseSetupShare(hashOf(url), justBefore).kind).toBe("ok");
  });
});

describe("buildShareText", () => {
  it("includes the names, the expiry time, 10 minutes and the URL", () => {
    const share = createSetupShare(config, now);
    if (!share) throw new Error("share not created");
    const url = buildSetupUrl("https://example.test/", share);
    const text = buildShareText(share, url);
    expect(text).toContain("スマパ#252 / シングルス / 予選");
    expect(text).toContain(`${formatExpiryTime(share)} まで(10分間)有効です。`);
    expect(text).toContain(url);
  });
});
