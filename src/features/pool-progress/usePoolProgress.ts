import { useCallback, useEffect, useState } from "react";
import type { Attendance, Entrant } from "../../domain/entities/entrant.js";
import type { MatchCard } from "../../domain/entities/matchCard.js";
import type { Pool } from "../../domain/entities/pool.js";
import {
  computeIsLocked,
  recomputeIsLocked,
} from "../../domain/rules/editLock.js";
import { finalMatchSide } from "../../domain/rules/finalMatch.js";
import {
  advanceWinner,
  reconcileAdvancement,
} from "../../domain/rules/matchProgression.js";
import { isTableInUse } from "../../domain/rules/matchStatus.js";
import {
  type NextMatchSuggestion,
  computeNextMatchSuggestions,
} from "../../domain/rules/nextMatchSuggestion.js";
import { computeIsPreviewMode } from "../../domain/rules/previewMode.js";
import { generateRoundRobinMatchCards } from "../../domain/rules/roundRobinGenerator.js";
import { isStreamLocked } from "../../domain/rules/streamLock.js";
import { isTableOccupied } from "../../domain/rules/tableAssignment.js";
import { createStartggClient } from "../../infra/startgg/client.js";
import {
  addStaffAssignment,
  getNotice,
} from "../../infra/storage/adminRepository.js";
import { getStartggConfig } from "../../infra/storage/adminRepository.js";
import {
  getEntrantsByPool,
  saveEntrant,
  saveEntrants,
} from "../../infra/storage/entrantRepository.js";
import {
  getMatchCardsByPool,
  saveMatchCard,
  saveMatchCards,
} from "../../infra/storage/matchCardRepository.js";
import { getPool, savePool } from "../../infra/storage/poolRepository.js";
import {
  type AddStationResult,
  addStation,
  applyAddedStation,
  suggestStationNumberForInput,
} from "../stations/addStation.js";
import {
  type StreamOverrideResult,
  overrideStream as overrideStreamOnStartgg,
} from "../streamOverride/overrideStream.js";
import { runSync } from "../sync/syncRunner.js";
import {
  requestSyncStatusRefresh,
  subscribeSyncStatusRefresh,
} from "../sync/syncStatusRefresh.js";
import type { MatchResultSubmission } from "./ScoreEntryForm.js";

/**
 * ユーザーフィードバック(2026-10-15): バックグラウンド同期
 * (useSyncScheduler、60秒間隔)はIndexedDBを正しく更新しているのに、
 * この画面の表示(pool/entrants/matchCards)はマウント時に1度読み込んだ
 * きり再読込されず、同期状態チップ(useSyncStatus.tsが別途5秒間隔で
 * ポーリング)だけが「同期済み」と進む一方で画面の中身が反映されない、
 * という報告のバグ修正。同じ間隔で画面側もIndexedDBから読み直す。
 */
const RELOAD_POLL_INTERVAL_MS = 5_000;

export interface FinalMatchNotice {
  matchCardId: string;
  side: "WINNERS" | "LOSERS";
  message: string;
}

interface UsePoolProgressResult {
  loading: boolean;
  poolId: string | null;
  pool: Pool | null;
  entrants: Entrant[];
  matchCards: MatchCard[];
  recordAttendance: (
    entrantId: string,
    attendance: Attendance,
  ) => Promise<void>;
  /** 点呼で、出欠が未確認の選手だけをまとめて出席にする。 */
  recordAllPresent: () => Promise<void>;
  startAwayPeriod: (entrantId: string, reason: string | null) => Promise<void>;
  endAwayPeriod: (entrantId: string) => Promise<void>;
  recordStaffAssignment: (staffName: string) => Promise<void>;
  recordResult: (
    matchCardId: string,
    result: MatchResultSubmission,
  ) => Promise<void>;
  completeOnboarding: () => Promise<void>;
  /**
   * 010-usability-signifiers(#2): 予選の最後の対戦を確定したときに出す案内
   * (確認するまで null 以外)。
   */
  finalMatchNotice: FinalMatchNotice | null;
  acknowledgeFinalMatchNotice: () => Promise<void>;
  /** 010-usability-signifiers: 注意事項を選手に説明し終えたことを記録する。 */
  markNoticeExplained: () => Promise<void>;
  /** 占有中の対戦台であれば何もせずfalseを返す(FR-014)。成功時はtrue。 */
  assignTable: (
    matchCardId: string,
    tableNumber: string | null,
  ) => Promise<boolean>;
  /**
   * 007-add-station-from-picker: 番号を入れて対戦台をプールに追加し、その
   * 対戦カードに割り当てる。start.ggに無ければ登録し、つながらなければ
   * 未登録として追加する(同期で登録する)。
   */
  addTable: (matchCardId: string, input: string) => Promise<AddStationResult>;
  /** 対戦台を追加するときの番号の初期値。 */
  suggestTableNumber: () => Promise<string>;
  /**
   * 006-stream-unassign-for-result: 配信台で進める予定だった対戦に、start.gg
   * 上で対戦台を割り当てて対戦台での進行に切り替える(成功時のみ配信ロックが
   * 外れる)。start.gg側で既に結果が確定していれば上書きせず同期する。
   */
  overrideStream: (
    matchCardId: string,
    tableNumber: string,
  ) => Promise<StreamOverrideResult>;
  /**
   * FR-017/FR-018/FR-026: 対戦台単位(複数)に、現在提示できる次戦候補の
   * 一覧。対戦カード一覧・組合せ図の強調表示(MatchCardList.tsx)と同じ
   * 計算を、モーダルに表示する候補の判定にも用いる。
   */
  nextMatchSuggestions: NextMatchSuggestion[];
  /**
   * FR-022: 結果確定直後、次戦候補が1件以上あれば自動的にtrueになる。
   * ユーザーフィードバック: 結果確定によって複数の対戦が同時に進行可能に
   * なった場合、呼び出す・進行中にするたびに残りの候補へ自動的に進む(全て
   * 表示し終えるか閉じるまでモーダルが開いたまま)。ただしモーダルを
   * 何も選ばずに閉じた場合は、残りの候補があっても自動では再表示しない
   * (「今やること」(openSuggestionModal)から手動で開き直す)。
   */
  suggestionModalOpen: boolean;
  /** 次戦候補が残っている場合に、モーダルを手動で開く(「今やること」・台状況用)。 */
  openSuggestionModal: () => void;
  /**
   * FR-024: 呼び出しのモーダルから、対戦を「呼び出し中」または「進行中」に
   * する(対戦台は選んだものをそのまま保存する。選ばなければ未設定)。
   * 次の候補が残っていれば、続けて次の候補のモーダルを開く。
   */
  callMatch: (
    matchCardId: string,
    tableNumber: string | null,
    status: "CALLED" | "IN_PROGRESS",
  ) => Promise<void>;
  /** FR-025: モーダルを何も選ばずに閉じる。 */
  dismissSuggestion: () => void;
  setInProgress: (matchCardId: string) => Promise<void>;
  /**
   * artifact更新(2026-10-17): 「進行中にする」操作の取り消し。start.ggへ
   * まだ反映されていない(statusLocalOnly)間に限って「未着手」へ戻せる
   * (既に反映済みの場合は、start.gg側に取り消すAPIが無いため、戻すと
   * 次回同期でstart.gg側の値に上書きされ元に戻ってしまう。そのため
   * 反映済みの場合は何もしない)。
   */
  setNotStarted: (matchCardId: string) => Promise<void>;
  /**
   * ユーザーフィードバック(2026-11-08): 対戦を「呼び出し中」(start.ggの
   * 黄色)にする。未着手から呼び出せるほか、進行中にしたものの
   * start.ggへまだ反映されていない(statusLocalOnly)間は呼び出し中へ
   * 戻せる(反映済みの進行中を戻すAPIはstart.gg側に無いため)。
   */
  setCalled: (matchCardId: string) => Promise<void>;
  /**
   * ユーザーフィードバック(2026-10-20): start.gg側の結果を正として破棄した
   * アプリの結果(discardedLocalResult)を、進行担当者が確認したことを記録
   * する(全カード分をまとめてnullに戻す)。
   */
  acknowledgeDiscardedResults: () => Promise<void>;
  /**
   * ユーザーフィードバック(2026-08-13): start.gg側でブラケットが未開始
   * (対戦カードのIDがpreview形式)の間は結果入力・対戦台変更・進行中
   * 設定を一切できないようにする(開始後にIDが実IDへ切り替わった際の
   * ローカルデータ孤立を、そもそも記録させないことで回避する)。
   */
  isPreviewMode: boolean;
}

/**
 * US2の中核フック。担当プール(FR-010: 1端末=1プール)のPool/Entrant/
 * MatchCardをロードし、全ての書き込みをオンライン/オフラインを問わず
 * まずIndexedDBへ即時コミットする(FR-012, FR-014)。
 */
export function usePoolProgress(): UsePoolProgressResult {
  const [loading, setLoading] = useState(true);
  const [poolId, setPoolId] = useState<string | null>(null);
  const [pool, setPool] = useState<Pool | null>(null);
  const [entrants, setEntrants] = useState<Entrant[]>([]);
  const [matchCards, setMatchCards] = useState<MatchCard[]>([]);
  const [suggestionModalOpen, setSuggestionModalOpen] = useState(false);
  const [finalMatchNotice, setFinalMatchNotice] =
    useState<FinalMatchNotice | null>(null);
  // MatchCardList.tsxの強調表示と同じ計算を都度そのまま使う(専用のstateに
  // 保持しない。永続化された対戦カード一覧から常に導出可能なため)。
  const nextMatchSuggestions = computeNextMatchSuggestions(
    matchCards,
    pool?.tableNumbers ?? [],
    entrants,
  );
  const isPreviewMode = computeIsPreviewMode(matchCards);

  const reload = useCallback(async (targetPoolId: string) => {
    const [loadedPool, loadedEntrants, rawCards] = await Promise.all([
      getPool(targetPoolId),
      getEntrantsByPool(targetPoolId),
      getMatchCardsByPool(targetPoolId),
    ]);
    // 過去(FR-023のlocalOnly対応より前)に記録された結果が、その後の同期で
    // 後続カードへの反映を上書きされてしまっているケースを自己修復する。
    // 後続の対戦がstart.gg側で進行・リセットされた場合のロック状態も追従させる。
    const loadedCards = recomputeIsLocked(reconcileAdvancement(rawCards));
    if (loadedCards.some((card, index) => card !== rawCards[index])) {
      await saveMatchCards(loadedCards);
    }
    setPool(loadedPool ?? null);
    setEntrants(loadedEntrants);
    setMatchCards(loadedCards);
    return { loadedPool, loadedEntrants, loadedCards };
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const config = await getStartggConfig();
      if (!config?.poolId) {
        if (!cancelled) setLoading(false);
        return;
      }
      if (!cancelled) setPoolId(config.poolId);

      const { loadedPool, loadedEntrants, loadedCards } = await reload(
        config.poolId,
      );

      if (
        !cancelled &&
        loadedPool?.bracketType === "ROUND_ROBIN" &&
        loadedCards.length === 0 &&
        loadedEntrants.length >= 2
      ) {
        const generated = generateRoundRobinMatchCards(
          config.poolId,
          loadedEntrants,
        );
        await saveMatchCards(generated);
        if (!cancelled) setMatchCards(generated);
      }
      if (!cancelled) setLoading(false);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [reload]);

  useEffect(() => {
    if (!poolId) return;
    const intervalId = setInterval(() => {
      void reload(poolId);
    }, RELOAD_POLL_INTERVAL_MS);
    // 同期が終わったら、次の読み直しを待たずに画面へ反映する。
    const unsubscribe = subscribeSyncStatusRefresh(() => {
      void reload(poolId);
    });
    return () => {
      clearInterval(intervalId);
      unsubscribe();
    };
  }, [poolId, reload]);

  const recordAttendance = useCallback(
    async (entrantId: string, attendance: Attendance) => {
      const target = entrants.find((entrant) => entrant.id === entrantId);
      if (!target) return;
      const updated: Entrant = {
        ...target,
        attendance,
        attendanceRecordedAt: new Date().toISOString(),
      };
      await saveEntrant(updated);
      setEntrants((prev) =>
        prev.map((entrant) => (entrant.id === entrantId ? updated : entrant)),
      );
    },
    [entrants],
  );

  const recordAllPresent = useCallback(async () => {
    const recordedAt = new Date().toISOString();
    const updated = entrants
      .filter((entrant) => entrant.attendance === "UNKNOWN")
      .map((entrant) => ({
        ...entrant,
        attendance: "PRESENT" as const,
        attendanceRecordedAt: recordedAt,
      }));
    if (updated.length === 0) return;
    await saveEntrants(updated);
    const byId = new Map(updated.map((entrant) => [entrant.id, entrant]));
    setEntrants((prev) =>
      prev.map((entrant) => byId.get(entrant.id) ?? entrant),
    );
  }, [entrants]);

  const startAwayPeriod = useCallback(
    async (entrantId: string, reason: string | null) => {
      const target = entrants.find((entrant) => entrant.id === entrantId);
      if (!target) return;
      const updated: Entrant = {
        ...target,
        awayPeriods: [
          ...target.awayPeriods,
          { startedAt: new Date().toISOString(), endedAt: null, reason },
        ],
      };
      await saveEntrant(updated);
      setEntrants((prev) =>
        prev.map((entrant) => (entrant.id === entrantId ? updated : entrant)),
      );
    },
    [entrants],
  );

  const endAwayPeriod = useCallback(
    async (entrantId: string) => {
      const target = entrants.find((entrant) => entrant.id === entrantId);
      if (!target) return;
      const lastOpenIndex = [...target.awayPeriods]
        .map((period, index) => ({ period, index }))
        .reverse()
        .find(({ period }) => period.endedAt === null)?.index;
      if (lastOpenIndex === undefined) return;
      const awayPeriods = target.awayPeriods.map((period, index) =>
        index === lastOpenIndex
          ? { ...period, endedAt: new Date().toISOString() }
          : period,
      );
      const updated: Entrant = { ...target, awayPeriods };
      await saveEntrant(updated);
      setEntrants((prev) =>
        prev.map((entrant) => (entrant.id === entrantId ? updated : entrant)),
      );
    },
    [entrants],
  );

  const recordStaffAssignment = useCallback(
    async (staffName: string) => {
      if (!poolId || !pool) return;
      await addStaffAssignment({
        poolId,
        staffName,
        recordedAt: new Date().toISOString(),
      });
      const updatedPool: Pool = { ...pool, staffName };
      await savePool(updatedPool);
      setPool(updatedPool);
    },
    [poolId, pool],
  );

  const recordResult = useCallback(
    async (matchCardId: string, result: MatchResultSubmission) => {
      if (isPreviewMode || !poolId) return;
      // 画面の表示は同期より遅れることがある。送信済みかどうかを古い表示で
      // 判断すると、送信直後の修正が「未送信の結果」として扱われ、次の同期で
      // 破棄されるため、保存済みの最新のカードを読み直して判断する。
      const latestCards = recomputeIsLocked(
        reconcileAdvancement(await getMatchCardsByPool(poolId)),
      );
      const target = latestCards.find((card) => card.id === matchCardId);
      if (!target || target.isLocked) return;
      // 005-stream-match-lock FR-004: 配信台が設定されている対戦カードは
      // 新規確定・結果修正のいずれも不可(このrecordResultは両方から
      // 共通して呼ばれるため、ここ1箇所のガードで両方をブロックできる)。
      if (isStreamLocked(target)) return;
      // ユーザーフィードバック(2026-11-09): start.ggへ送信済みの結果の修正
      // かどうか(未送信の結果を直すだけなら、新しい結果の入力と同じ)。
      // 修正前の結果をcorrectionOfに残し、同期(syncRunner.ts)でstart.gg側の
      // 修正前の結果を上書きできるようにする。送信前に重ねて修正した場合は、
      // start.gg側にある最初の結果を保つ。
      const isCorrectionOfSyncedResult =
        target.status === "COMPLETED" && !target.localOnly;
      const correctionOf = isCorrectionOfSyncedResult
        ? { winnerId: target.winnerId, score: target.score }
        : target.correctionOf;
      const editHistory =
        target.status === "COMPLETED"
          ? [
              ...target.editHistory,
              {
                editedAt: new Date().toISOString(),
                previousWinnerId: target.winnerId,
                previousScore: target.score,
                editedBy: pool?.staffName ?? null,
              },
            ]
          : target.editHistory;
      const updated: MatchCard = {
        ...target,
        correctionOf,
        editHistory,
        entrant1Score: result.entrant1Score,
        entrant2Score: result.entrant2Score,
        entrant1DQ: result.entrant1DQ,
        entrant2DQ: result.entrant2DQ,
        entrant1W: result.entrant1W,
        entrant2W: result.entrant2W,
        winnerId: result.winnerId,
        score: result.score,
        status: "COMPLETED",
        // 009-call-order-fairness: 結果を新しく確定した時刻(次の対戦の
        // 候補の先着順に使う)。修正では試合が終わった時刻は変わらないため
        // 元の値を保つ。
        completedAt:
          target.status === "COMPLETED"
            ? (target.completedAt ?? null)
            : new Date().toISOString(),
        localOnly: true,
        // 結果確定によりステータスはCOMPLETEDへ確定するため、進行中送信
        // (statusLocalOnly)は不要になる。M1(reportMatchResult)の送信で
        // status/scoreはまとめて反映されるため、ここで残しておくと
        // markSetInProgressへの無意味な再送信が発生してしまう。
        statusLocalOnly: false,
      };
      const replaced = latestCards.map((card) =>
        card.id === matchCardId ? updated : card,
      );
      // 後続の対戦カード(entrant1/entrant2SourceMatchIdでこのカードを出場元
      // として参照しているカード)へ結果を送り込む(FR-023)。同じ側を参照
      // していれば勝者、別の側(勝者側→敗者側)を参照していれば敗者を送る。
      // startgg同期後はstart.gg側で反映されるが、オフラインでの結果入力
      // ではここで自分で反映しないと後続カードがBYEのまま止まって見える。
      const nextCards = advanceWinner(replaced, updated);
      // 後続カードのロック状態を再計算し(FR-022)、変化した全カードを
      // 永続化する(修正対象自身だけでなく、新たにロックされた先行カードも
      // 反映しないと、リロード後にロック状態が失われてしまうため)。
      const relocked = nextCards.map((card) => ({
        ...card,
        isLocked: computeIsLocked(card, nextCards),
      }));
      await saveMatchCards(relocked);
      setMatchCards(relocked);

      // FR-017/FR-022: 結果確定直後、次戦候補が1件以上あればモーダルを
      // 開く。結果確定によって複数の対戦台分の候補が同時に進行可能になる
      // 場合もあるため、対戦台単位の件数に関わらずここでは「1件以上
      // あるか」だけを判定し、実際にどれを表示するかはnextMatchSuggestions
      // (常に対戦カード一覧から都度導出)を参照する。
      const suggestions = computeNextMatchSuggestions(
        relocked,
        pool?.tableNumbers ?? [],
        entrants,
      );
      setSuggestionModalOpen(suggestions.length > 0);

      // 010-usability-signifiers(#2): 新しく確定した対戦が予選の最後の対戦
      // なら、管理画面で設定した説明をポップアップで出す(説明が空・確認済み
      // なら出さない。結果の修正では出さない)。
      const side =
        target.status === "COMPLETED"
          ? null
          : finalMatchSide(updated, relocked);
      if (
        side &&
        pool &&
        !pool.acknowledgedFinalMatchIds.includes(updated.id)
      ) {
        const notice = await getNotice(pool.tournamentSlug);
        const message =
          side === "WINNERS"
            ? (notice?.winnersFinalMessage ?? "")
            : (notice?.losersFinalMessage ?? "");
        if (message.trim() !== "") {
          setFinalMatchNotice({ matchCardId: updated.id, side, message });
        }
      }
    },
    [poolId, pool, isPreviewMode, entrants],
  );

  const acknowledgeFinalMatchNotice = useCallback(async () => {
    if (!finalMatchNotice || !pool) {
      setFinalMatchNotice(null);
      return;
    }
    const latest = (await getPool(pool.id)) ?? pool;
    const updatedPool = await savePool({
      ...latest,
      acknowledgedFinalMatchIds: [
        ...latest.acknowledgedFinalMatchIds.filter(
          (id) => id !== finalMatchNotice.matchCardId,
        ),
        finalMatchNotice.matchCardId,
      ],
    });
    setPool(updatedPool);
    setFinalMatchNotice(null);
  }, [finalMatchNotice, pool]);

  const assignTable = useCallback(
    async (matchCardId: string, tableNumber: string | null) => {
      if (isPreviewMode) return false;
      const target = matchCards.find((card) => card.id === matchCardId);
      if (!target) return false;
      // 005-stream-match-lock FR-003: 配信台が設定されている対戦カードは
      // 対戦台の割り当て・変更を不可にする。
      if (isStreamLocked(target)) return false;
      // ユーザーフィードバック(2026-10-19): 占有中判定は、このカード自身が
      // 進行中の場合のみ適用する(進行中同士で同じ対戦台を選んだ場合のみ
      // ブロックする。未着手のカードは全ての対戦台から自由に選べる)。
      if (
        tableNumber !== null &&
        isTableInUse(target.status) &&
        isTableOccupied(tableNumber, matchCards, matchCardId)
      ) {
        return false;
      }
      // ユーザーフィードバック(2026-10-19): 対戦台番号はローカルに保存する
      // だけでは不十分で、start.gg側のstationにも反映する必要がある
      // (反映しないと「対戦台の情報がstartggに反映されない」)。
      // tableLocalOnlyは対戦台の送信待ちだけを示す専用フラグ(statusLocal
      // Onlyとは独立。既にIN_PROGRESSな対戦カードに対戦台だけ変更する
      // ケースで、statusLocalOnlyを流用すると不要なmarkSetInProgressが
      // 「Set is already started」で失敗し、その巻き添えで対戦台の送信
      // 自体が行われなくなる不具合があったため分離した)。
      const updated: MatchCard = {
        ...target,
        tableNumber,
        tableLocalOnly: true,
      };
      await saveMatchCard(updated);
      setMatchCards((prev) =>
        prev.map((card) => (card.id === matchCardId ? updated : card)),
      );
      return true;
    },
    [matchCards, isPreviewMode],
  );

  const callMatch = useCallback(
    async (
      matchCardId: string,
      tableNumber: string | null,
      status: "CALLED" | "IN_PROGRESS",
    ) => {
      if (isPreviewMode) return;
      const target = matchCards.find((card) => card.id === matchCardId);
      if (!target || target.status !== "NOT_STARTED") return;
      // 005-stream-match-lock: 配信台の対戦はモーダル自体を出さないが、
      // 念のための安全弁として同様にガードする。
      if (isStreamLocked(target)) return;
      const updated: MatchCard = {
        ...target,
        status,
        tableNumber,
        // ユーザーフィードバック(2026-08-13): 状態の変更・対戦台番号を
        // startgg側にも反映できるようにする(syncRunner.tsのrunSyncが
        // 送信するまでのキュー)。この操作は状態と対戦台を同時に変更する
        // ため、両方のフラグを立てる。
        statusLocalOnly: true,
        tableLocalOnly: true,
      };
      const nextCards = matchCards.map((card) =>
        card.id === matchCardId ? updated : card,
      );
      await saveMatchCard(updated);
      setMatchCards(nextCards);

      // どこから開いた場合も、残りの次戦候補があれば続けてモーダルに
      // 表示する(閉じた場合は自動再表示しない、dismissSuggestion参照)。
      const remaining = computeNextMatchSuggestions(
        nextCards,
        pool?.tableNumbers ?? [],
        entrants,
      );
      setSuggestionModalOpen(remaining.length > 0);
    },
    [matchCards, pool, isPreviewMode, entrants],
  );

  const dismissSuggestion = useCallback(() => {
    setSuggestionModalOpen(false);
  }, []);

  const openSuggestionModal = useCallback(() => {
    setSuggestionModalOpen(true);
  }, []);

  const setInProgress = useCallback(
    async (matchCardId: string) => {
      if (isPreviewMode) return;
      const target = matchCards.find((card) => card.id === matchCardId);
      // ユーザーフィードバック(2026-11-08): 呼び出し中からも進行中にできる。
      if (
        !target ||
        (target.status !== "NOT_STARTED" && target.status !== "CALLED")
      ) {
        return;
      }
      // 005-stream-match-lock FR-002: 配信台が設定されている対戦カードは
      // 「進行中にする」操作を不可にする。
      if (isStreamLocked(target)) return;
      const updated: MatchCard = {
        ...target,
        status: "IN_PROGRESS",
        statusLocalOnly: true,
      };
      await saveMatchCard(updated);
      setMatchCards((prev) =>
        prev.map((card) => (card.id === matchCardId ? updated : card)),
      );
    },
    [matchCards, isPreviewMode],
  );

  const setNotStarted = useCallback(
    async (matchCardId: string) => {
      if (isPreviewMode) return;
      const target = matchCards.find((card) => card.id === matchCardId);
      if (
        !target ||
        (target.status !== "CALLED" && target.status !== "IN_PROGRESS")
      ) {
        return;
      }
      // start.ggへ既に反映済み(statusLocalOnlyがfalse)の場合は、取り消す
      // APIが無いため何もしない(次回同期でstart.gg側の値に上書きされ、
      // 元に戻ってしまうのを防ぐ)。
      if (!target.statusLocalOnly) return;
      const updated: MatchCard = {
        ...target,
        status: "NOT_STARTED",
        statusLocalOnly: false,
      };
      await saveMatchCard(updated);
      setMatchCards((prev) =>
        prev.map((card) => (card.id === matchCardId ? updated : card)),
      );
    },
    [matchCards, isPreviewMode],
  );

  const setCalled = useCallback(
    async (matchCardId: string) => {
      if (isPreviewMode) return;
      const target = matchCards.find((card) => card.id === matchCardId);
      if (!target || isStreamLocked(target)) return;
      // 未着手からは常に呼び出せる。進行中から戻すのは、start.ggへまだ
      // 反映されていない間だけ(反映済みの進行中を呼び出し中へ戻すAPIは
      // start.gg側に無く、戻しても次回同期で進行中に上書きされるため)。
      const canCall =
        target.status === "NOT_STARTED" ||
        (target.status === "IN_PROGRESS" && target.statusLocalOnly);
      if (!canCall) return;
      const updated: MatchCard = {
        ...target,
        status: "CALLED",
        statusLocalOnly: true,
      };
      await saveMatchCard(updated);
      setMatchCards((prev) =>
        prev.map((card) => (card.id === matchCardId ? updated : card)),
      );
    },
    [matchCards, isPreviewMode],
  );

  const acknowledgeDiscardedResults = useCallback(async () => {
    const acknowledged = matchCards
      .filter((card) => card.discardedLocalResult !== null)
      .map((card) => ({ ...card, discardedLocalResult: null }));
    if (acknowledged.length === 0) return;
    await saveMatchCards(acknowledged);
    const byId = new Map(acknowledged.map((card) => [card.id, card]));
    setMatchCards((prev) => prev.map((card) => byId.get(card.id) ?? card));
  }, [matchCards]);

  const completeOnboarding = useCallback(async () => {
    if (!pool) return;
    const updatedPool: Pool = {
      ...pool,
      onboardingCompletedAt: new Date().toISOString(),
    };
    await savePool(updatedPool);
    setPool(updatedPool);
  }, [pool]);

  const updatePoolField = useCallback(
    async (patch: Partial<Pool>) => {
      if (!pool) return;
      const latest = (await getPool(pool.id)) ?? pool;
      const updatedPool = await savePool({ ...latest, ...patch });
      setPool(updatedPool);
    },
    [pool],
  );

  const markNoticeExplained = useCallback(
    () => updatePoolField({ noticeExplainedAt: new Date().toISOString() }),
    [updatePoolField],
  );

  const startggClientAndSlug = useCallback(async () => {
    const config = await getStartggConfig();
    const tournamentSlug =
      pool?.tournamentSlug ?? config?.tournamentSlug ?? null;
    const client = config?.syncToken
      ? createStartggClient(config.syncToken)
      : null;
    return { client, tournamentSlug };
  }, [pool]);

  const addTable = useCallback(
    async (matchCardId: string, input: string): Promise<AddStationResult> => {
      if (!pool) {
        return { kind: "invalid", message: "プールが読み込まれていません。" };
      }
      const { client, tournamentSlug } = await startggClientAndSlug();
      const result = await addStation({
        client,
        tournamentSlug,
        input,
        poolTableNumbers: pool.tableNumbers,
      });
      if (result.kind !== "added") return result;
      // 追加中に同期等でプールが更新されている可能性があるため、保存直前に
      // 読み直したものに反映する。
      const latestPool = (await getPool(pool.id)) ?? pool;
      const updatedPool = await savePool(applyAddedStation(latestPool, result));
      setPool(updatedPool);
      if (result.registration === "pending") requestSyncStatusRefresh();
      // 新しい対戦台なので通常は占有中にならない。失敗してもプールへの
      // 追加は戻さない(start.ggに登録済み、または同期で登録される予定)。
      await assignTable(matchCardId, result.tableNumber);
      return result;
    },
    [pool, startggClientAndSlug, assignTable],
  );

  const suggestTableNumber = useCallback(async () => {
    const { client, tournamentSlug } = await startggClientAndSlug();
    return suggestStationNumberForInput({
      client,
      tournamentSlug,
      poolTableNumbers: pool?.tableNumbers ?? [],
    });
  }, [pool, startggClientAndSlug]);

  const overrideStream = useCallback(
    async (
      matchCardId: string,
      tableNumber: string,
    ): Promise<StreamOverrideResult> => {
      const target = matchCards.find((card) => card.id === matchCardId);
      if (!target || !poolId) {
        return {
          kind: "failed",
          message: "対戦カードが見つかりません。",
        };
      }
      const { client, tournamentSlug } = await startggClientAndSlug();
      const result = await overrideStreamOnStartgg({
        client,
        poolId,
        tournamentSlug,
        card: target,
        tableNumber,
      });
      if (result.kind === "overridden") {
        setMatchCards((prev) =>
          prev.map((card) => (card.id === matchCardId ? result.card : card)),
        );
      } else if (result.kind === "already-completed") {
        // start.gg側(配信側)の結果を取り込む(spec FR-008)。
        void runSync().then(() => reload(poolId));
      }
      return result;
    },
    [matchCards, poolId, startggClientAndSlug, reload],
  );

  return {
    loading,
    poolId,
    pool,
    entrants,
    matchCards,
    recordAttendance,
    recordAllPresent,
    startAwayPeriod,
    endAwayPeriod,
    recordStaffAssignment,
    recordResult,
    completeOnboarding,
    markNoticeExplained,
    finalMatchNotice,
    acknowledgeFinalMatchNotice,
    assignTable,
    addTable,
    suggestTableNumber,
    overrideStream,
    nextMatchSuggestions,
    suggestionModalOpen,
    openSuggestionModal,
    callMatch,
    dismissSuggestion,
    setInProgress,
    setNotStarted,
    setCalled,
    acknowledgeDiscardedResults,
    isPreviewMode,
  };
}
