import { z } from "zod";

export const BracketTypeSchema = z.enum([
  "ROUND_ROBIN",
  "SINGLE_ELIMINATION",
  "DOUBLE_ELIMINATION",
  "OTHER",
]);

export const PoolSchema = z.object({
  id: z.string().min(1),
  displayIdentifier: z.string().min(1),
  tournamentSlug: z.string().min(1),
  eventId: z.string().min(1),
  phaseId: z.string().min(1),
  className: z.string().nullable(),
  bracketType: BracketTypeSchema,
  staffName: z.string().nullable(),
  lastSyncedAt: z.string().datetime().nullable(),
  /** 印刷ヘッダー表示用(FR-024)。初期化時にstartggの一覧取得結果から保存。 */
  tournamentName: z.string().nullable().default(null),
  eventName: z.string().nullable().default(null),
  /** 画面ヘッダー表示用。初期化時にstartggの一覧取得結果から保存。 */
  phaseName: z.string().nullable().default(null),
  /**
   * プール設定後、初回に進行担当者→出欠確認→注意事項のオンボーディング
   * ウィザードを表示済みかどうか(端末×プール単位で1回)。ウィザードの
   * 完了・キャンセルいずれでも記録し、以後は再表示しない。
   */
  onboardingCompletedAt: z.string().datetime().nullable().default(null),
  /**
   * 002-match-scoring-and-flow FR-011/FR-015: プールで使用する対戦台の番号
   * (会場の卓番号をそのまま手入力する。例: ["101", "102", "103", "105"])。
   * 1〜Nの連番とは限らないため、単純な「台数」ではなく番号の一覧として
   * 保持する。空配列は「対戦台を設定していない」ことを表し、対戦台に
   * 紐付かない従来型の次戦サジェストにフォールバックする。
   */
  tableNumbers: z.array(z.string().min(1)).default([]),
  /**
   * 007-add-station-from-picker FR-007: プールの対戦台(`tableNumbers`)の
   * うち、まだstart.ggに登録できていない番号。電波が無い等でその場で
   * 登録できなかった対戦台をここに記録し、定期同期で登録する
   * (syncRunner.ts)。1件以上ある間は強い注意書きを出し続ける
   * (SyncStatusSnackbar.tsx)。常に`tableNumbers`の部分集合。
   */
  pendingStationNumbers: z.array(z.string().min(1)).default([]),
  /**
   * 010-usability-signifiers: 段階の帯(点呼 → 説明 → 進行)の判定に使う。
   * 注意事項を選手に説明し終えた時刻、点呼・説明をとばして進行を始めた
   * 時刻(poolStage.ts)。
   */
  noticeExplainedAt: z.string().datetime().nullable().default(null),
  progressStartedAt: z.string().datetime().nullable().default(null),
  /**
   * 010-usability-signifiers: 予選の最後の対戦の案内(ポップアップ)を
   * 確認した対戦のID。同じ対戦では二度と出さない。
   */
  acknowledgedFinalMatchIds: z.array(z.string().min(1)).default([]),
});

export type Pool = z.infer<typeof PoolSchema>;
export type BracketType = z.infer<typeof BracketTypeSchema>;
