import { z } from "zod";

/**
 * 008-multi-device-setup: 設定済みの端末から他の端末へ渡す初期設定
 * (data-model.md「SetupShare」)。URLのフラグメント(`#setup=`)に
 * base64url(JSON)で載せる。作るとき・受け取るときの両方でこのスキーマで
 * 検証する(URLは外部入力のため、原則II)。担当プール・対戦台・進行の
 * 記録は含めない(spec FR-002)。
 */
export const SetupShareSchema = z.object({
  v: z.literal(1),
  token: z.string().min(1),
  tournamentSlug: z.string().min(1),
  tournamentName: z.string().min(1),
  eventId: z.string().min(1),
  eventName: z.string().min(1),
  phaseId: z.string().min(1),
  phaseName: z.string().min(1),
  /** 有効期限(ISO 8601)。共有の画面を開いた時刻+10分(spec FR-009)。 */
  expiresAt: z.string().datetime(),
  /**
   * 010-usability-signifiers: 進行ルールと、予選の最後の対戦の説明も渡す
   * (任意。古い形の共有でも読めるようにする)。
   */
  rules: z.string().optional(),
  winnersFinalMessage: z.string().optional(),
  losersFinalMessage: z.string().optional(),
});

export type SetupShare = z.infer<typeof SetupShareSchema>;
