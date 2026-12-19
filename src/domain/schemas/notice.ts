import { z } from "zod";

export const NoticeSchema = z.object({
  tournamentSlug: z.string().min(1),
  body: z.string(),
  hasEmergencyContact: z.boolean(),
  lastSyncedAt: z.string().datetime().nullable(),
  /**
   * 010-usability-signifiers(#2): 予選勝者側/敗者側の最後の対戦が終わった
   * ときにポップアップで出す説明。空なら出さない。
   */
  winnersFinalMessage: z.string().default(""),
  losersFinalMessage: z.string().default(""),
});

export type Notice = z.infer<typeof NoticeSchema>;
