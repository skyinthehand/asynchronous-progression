import { createContext, useContext } from "react";
import type { AddStationResult } from "../stations/addStation.js";
import type { StreamOverrideResult } from "../streamOverride/overrideStream.js";

/**
 * 007-add-station-from-picker: 対戦カードの編集画面(MatchCardEntry)から
 * 対戦台を追加するための操作。PoolProgressScreen が usePoolProgress の
 * 操作を渡し、MatchCardEntry が受け取る。一覧・組合せ図の各層
 * (MatchCardList → BracketBoard → MatchCardEntry)に props を通さずに
 * 済むよう context にする。提供されていない画面(テスト・次戦候補
 * モーダル等)では追加の操作は出ない。
 */
export interface TableAdditionValue {
  addTable: (matchCardId: string, input: string) => Promise<AddStationResult>;
  suggestTableNumber: () => Promise<string>;
  /** start.ggにまだ登録されていない対戦台の番号。 */
  pendingNumbers: string[];
  /**
   * 006-stream-unassign-for-result: 配信台で進める予定だった対戦を対戦台での
   * 進行に切り替える(確認モーダルから呼ぶ)。
   */
  overrideStream?: (
    matchCardId: string,
    tableNumber: string,
  ) => Promise<StreamOverrideResult>;
}

export const TableAdditionContext = createContext<TableAdditionValue | null>(
  null,
);

export function useTableAddition(): TableAdditionValue | null {
  return useContext(TableAdditionContext);
}
