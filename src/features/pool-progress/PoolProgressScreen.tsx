import { useState } from "react";
import type { MatchCard } from "../../domain/entities/matchCard.js";
import { computeNextActions } from "../../domain/rules/nextActions.js";
import { computeBlockedMatches } from "../../domain/rules/nextMatchSuggestion.js";
import { computePoolFinished } from "../../domain/rules/poolFinished.js";
import { type PoolStage, poolStage } from "../../domain/rules/poolStage.js";
import { isStreamLocked } from "../../domain/rules/streamLock.js";
import { isTableOccupied } from "../../domain/rules/tableAssignment.js";
import { useNotice } from "../notice/useNotice.js";
import { PrintPage } from "../print/PrintPage.js";
import { CallMatchModal } from "./CallMatchModal.js";
import { DiscardedResultModal } from "./DiscardedResultModal.js";
import { FinalMatchNoticeModal } from "./FinalMatchNoticeModal.js";
import { FinalsGuidePage } from "./FinalsGuidePage.js";
import { MatchCardEditModal } from "./MatchCardEditModal.js";
import { MatchCardList } from "./MatchCardList.js";
import { NextActionsPanel } from "./NextActionsPanel.js";
import { NoticePage } from "./NoticePage.js";
import { PlayersPage } from "./PlayersPage.js";
import { PoolInfoPage } from "./PoolInfoPage.js";
import { type HeaderMenuItem, ProgressHeader } from "./ProgressHeader.js";
import { RollCallList } from "./RollCallList.js";
import type { MatchResultSubmission } from "./ScoreEntryForm.js";
import { TableAdditionContext } from "./TableAdditionContext.js";
import { TableStatusPage } from "./TableStatusPage.js";
import { usePoolProgress } from "./usePoolProgress.js";

/** 段階の画面とは別に、上部のボタンやメニューから開く画面。 */
type PageKey = "PLAYERS" | "TABLES" | "GUIDE" | "NOTICE" | "INFO";

const PAGE_TITLE: Record<PageKey, string> = {
  PLAYERS: "点呼・離席",
  TABLES: "台状況",
  GUIDE: "本戦案内",
  NOTICE: "注意事項・進行ルール",
  INFO: "プール情報・担当者",
};

const STAGE_LABEL: Record<PoolStage, string> = {
  ROLL_CALL: "点呼",
  BRIEFING: "注意事項の説明",
  PROGRESS: "進行",
};

/** start.ggのプール名は「1」「A1」のような短い名前のため「Pool」を付ける。 */
function poolTitle(displayIdentifier: string): string {
  return /pool|プール/i.test(displayIdentifier)
    ? displayIdentifier
    : `Pool ${displayIdentifier}`;
}

interface PoolProgressScreenProps {
  onOpenAdmin: () => void;
}

/**
 * プールの進行画面。010-usability-signifiers(screen-design.md)で、今の段階
 * (点呼 → 注意事項の説明 → 進行)で使うものだけを出す形にした。進行中は
 * 「今やること」を1件とブラケットだけを出し、ほかは上部のボタンとメニューから
 * 別の画面として開く。
 */
export function PoolProgressScreen({ onOpenAdmin }: PoolProgressScreenProps) {
  const {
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
  } = usePoolProgress();
  const { notice } = useNotice();
  const [printing, setPrinting] = useState(false);
  const [page, setPage] = useState<PageKey | null>(null);
  const [openCardId, setOpenCardId] = useState<string | null>(null);

  if (loading) {
    return <p>プール情報を読み込んでいます…</p>;
  }

  if (!poolId) {
    return (
      <>
        <ProgressHeader title="予選プール進行" onOpenAdmin={onOpenAdmin} />
        <div className="pool-not-configured">
          <h2>対象プールが未設定です</h2>
          <p className="note">
            この端末で進行するプールを、管理画面から設定してください。
          </p>
          <ol>
            <li>画面右上の「管理画面」ボタンを押す</li>
            <li>
              「01 初期化」で start.gg の Personal Access Token を入力し、
              「次へ」を押す
            </li>
            <li>
              「大会一覧を取得」(または大会スラッグを直接入力)で対象の大会を
              選び、「選択」を押す
            </li>
            <li>種目・フェーズを選び、「選択」を押す</li>
            <li>
              この端末で担当するプールを1つ選び、「このプールを選択」を押す
            </li>
          </ol>
          <p className="note">
            選択が完了すると自動的に同期が始まり、この画面に進行表が
            表示されます。
          </p>
        </div>
      </>
    );
  }

  // ユーザーフィードバック(2026-08-17): 総当り(ROUND_ROBIN)形式は動作
  // 確認がまだ不十分なため、後日対応予定として当面は非対応にする。管理
  // 画面の選択時点でも新規選択は防いでいるが(TournamentDrillDown.tsx)、
  // 既に選択済みの総当りプールが残っているケースに備え、ここでもプール
  // 全体をブロックする。
  if (pool?.bracketType === "ROUND_ROBIN") {
    return (
      <>
        <ProgressHeader title="予選プール進行" onOpenAdmin={onOpenAdmin} />
        <p role="alert">
          総当り形式のプールは現在非対応です。動作確認が整い次第、後日
          対応予定です。管理画面から別のプールを選択してください。
        </p>
      </>
    );
  }

  if (printing && pool) {
    return (
      <PrintPage
        pool={pool}
        matchCards={matchCards}
        entrants={entrants}
        onClose={() => setPrinting(false)}
      />
    );
  }

  const entrantById = new Map(entrants.map((entrant) => [entrant.id, entrant]));
  const cardById = new Map(matchCards.map((card) => [card.id, card]));
  const tableNumbers = pool?.tableNumbers ?? [];
  const pendingNumbers = pool?.pendingStationNumbers ?? [];
  const nextCard =
    cardById.get(nextMatchSuggestions[0]?.matchCardId ?? "") ?? null;
  const nextCardIds = new Set(nextMatchSuggestions.map((s) => s.matchCardId));
  // 出欠/離席により次戦候補から外れている「保留」の対戦。
  const blockedMatches = computeBlockedMatches(
    matchCards,
    entrants,
    nextCardIds,
  );
  const nextActions = isPreviewMode
    ? []
    : computeNextActions(matchCards, nextMatchSuggestions, entrants);

  const stage = poolStage(pool, entrants, matchCards);
  const hasFinishedEntrant = entrants.some((entrant) =>
    computePoolFinished(entrant.id, matchCards),
  );

  const menuItems: HeaderMenuItem[] = [
    ...(stage === "BRIEFING"
      ? [{ label: PAGE_TITLE.PLAYERS, onSelect: () => setPage("PLAYERS") }]
      : []),
    ...(stage !== "BRIEFING"
      ? [{ label: PAGE_TITLE.NOTICE, onSelect: () => setPage("NOTICE") }]
      : []),
    { label: PAGE_TITLE.INFO, onSelect: () => setPage("INFO") },
  ];

  // 開いている対戦のモーダル。まだ始まっていない対戦は呼び出し、それ以外は
  // 編集を出す。ブラケット・台状況から開いた対戦が無いときは、次戦候補の
  // 先頭を出す(結果の確定後・呼び出したあとの自動表示)。
  const activeCard: MatchCard | null =
    isPreviewMode || finalMatchNotice
      ? null
      : openCardId
        ? (cardById.get(openCardId) ?? null)
        : suggestionModalOpen
          ? nextCard
          : null;
  const canCall =
    activeCard !== null &&
    activeCard.status === "NOT_STARTED" &&
    activeCard.entrant1Id !== null &&
    activeCard.entrant2Id !== null;

  function closeMatchModal() {
    setOpenCardId(null);
    dismissSuggestion();
  }

  function submitResult(matchCardId: string, result: MatchResultSubmission) {
    closeMatchModal();
    void recordResult(matchCardId, result);
  }

  function call(
    matchCardId: string,
    tableNumber: string | null,
    status: "CALLED" | "IN_PROGRESS",
  ) {
    closeMatchModal();
    void callMatch(matchCardId, tableNumber, status);
  }

  return (
    // 007-add-station-from-picker: 対戦の編集画面から対戦台を追加できる
    // ようにする(呼び出しのモーダルでは追加の操作は出さない)。
    <TableAdditionContext.Provider
      value={{ addTable, suggestTableNumber, pendingNumbers, overrideStream }}
    >
      <ProgressHeader
        title={poolTitle(pool?.displayIdentifier ?? poolId)}
        progressText={
          stage === "PROGRESS"
            ? `${matchCards.filter((card) => card.status === "COMPLETED").length} / ${matchCards.length} 完了`
            : null
        }
        menuItems={menuItems}
        onOpenAdmin={onOpenAdmin}
      >
        {stage === "PROGRESS" && (
          <>
            {/* 途中から出るボタンなので、ほかのボタンが動かないよう一番左に
                置く(ボタンの列は右寄せ)。 */}
            {hasFinishedEntrant && (
              <button type="button" onClick={() => setPage("GUIDE")}>
                {PAGE_TITLE.GUIDE}
              </button>
            )}
            <button type="button" onClick={() => setPage("PLAYERS")}>
              {PAGE_TITLE.PLAYERS}
            </button>
            <button type="button" onClick={() => setPage("TABLES")}>
              {PAGE_TITLE.TABLES}
            </button>
          </>
        )}
      </ProgressHeader>

      <div
        className={[
          "pool-progress-screen",
          isPreviewMode ? "pool-progress-screen--preview" : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {isPreviewMode && (
          <p className="pool-progress-preview-banner no-print">
            {
              "start.gg側でこのプールのブラケットがまだ開始されていません。start.ggの管理画面で「Start Bracket」を押してから、管理画面の「データを再取得」を押してください。それまで結果入力・対戦台設定・進行中への変更はできません。"
            }
          </p>
        )}

        {page && (
          <div className="page-head no-print">
            <button type="button" onClick={() => setPage(null)}>
              {STAGE_LABEL[stage]}に戻る
            </button>
            <h2>{PAGE_TITLE[page]}</h2>
          </div>
        )}

        {page === null && stage === "ROLL_CALL" && (
          <RollCallList
            entrants={entrants}
            onRecordAttendance={recordAttendance}
            onRecordAllPresent={() => void recordAllPresent()}
          />
        )}
        {page === null && stage === "BRIEFING" && (
          <NoticePage
            notice={notice}
            onExplained={() => void markNoticeExplained()}
          />
        )}
        {page === "NOTICE" && <NoticePage notice={notice} />}
        {page === "PLAYERS" && (
          <PlayersPage
            entrants={entrants}
            matchCards={matchCards}
            nextCardIds={nextCardIds}
            onRecordAttendance={recordAttendance}
            onStartAwayPeriod={startAwayPeriod}
            onEndAwayPeriod={endAwayPeriod}
          />
        )}
        {page === "TABLES" && (
          <TableStatusPage
            tableNumbers={tableNumbers}
            matchCards={matchCards}
            entrantById={entrantById}
            nextCard={nextCard}
            readOnly={isPreviewMode}
            onOpenCard={setOpenCardId}
            onCallNext={openSuggestionModal}
          />
        )}
        {page === "GUIDE" && (
          <FinalsGuidePage
            notice={notice}
            matchCards={matchCards}
            entrantById={entrantById}
          />
        )}
        {page === "INFO" && (
          <PoolInfoPage
            pool={pool}
            freeTableCount={
              tableNumbers.filter((n) => !isTableOccupied(n, matchCards)).length
            }
            onRecordStaffAssignment={recordStaffAssignment}
          />
        )}

        {page === null && stage === "PROGRESS" && (
          <>
            {!isPreviewMode && (
              <section
                aria-label="今やること"
                className="next-match-section no-print"
              >
                <NextActionsPanel
                  actions={nextActions}
                  matchCards={matchCards}
                  entrantById={entrantById}
                  onCall={openSuggestionModal}
                  onStart={setInProgress}
                  onEnterResult={setOpenCardId}
                />
              </section>
            )}
            <MatchCardList
              pool={pool}
              matchCards={matchCards}
              entrants={entrants}
              currentActionCardId={nextActions[0]?.matchCardId ?? null}
              onOpenCard={setOpenCardId}
              onRecordResult={recordResult}
              onAssignTable={assignTable}
              onSetInProgress={setInProgress}
              onSetCalled={setCalled}
              readOnly={isPreviewMode}
            />
            {blockedMatches.map((blocked) => (
              <p className="blocked-match-note" key={blocked.matchCardId}>
                <span className="chip red">保留</span>
                <span>
                  <strong>
                    {cardById.get(blocked.matchCardId)?.identifier}
                  </strong>{" "}
                  は {blocked.reason} のため開始できません
                </span>
              </p>
            ))}
          </>
        )}

        {activeCard &&
          !isStreamLocked(activeCard) &&
          (canCall ? (
            <CallMatchModal
              // 対戦ごとに対戦台の選択をリセットするため、対戦カードIDを
              // keyにする(次の候補に進んだとき、直前の選択を残さない)。
              key={activeCard.id}
              card={activeCard}
              entrantById={entrantById}
              tableNumbers={tableNumbers}
              pendingNumbers={pendingNumbers}
              matchCards={matchCards}
              onCall={(tableNumber) =>
                call(activeCard.id, tableNumber, "CALLED")
              }
              onStart={(tableNumber) =>
                call(activeCard.id, tableNumber, "IN_PROGRESS")
              }
              onSubmitResult={(result) => submitResult(activeCard.id, result)}
              onClose={closeMatchModal}
            />
          ) : (
            !activeCard.isLocked && (
              <MatchCardEditModal
                key={activeCard.id}
                card={activeCard}
                entrantById={entrantById}
                tableNumbers={tableNumbers}
                matchCards={matchCards}
                onSubmitResult={(result) => submitResult(activeCard.id, result)}
                onAssignTable={assignTable}
                onSetInProgress={setInProgress}
                onSetNotStarted={setNotStarted}
                onSetCalled={setCalled}
                onClose={closeMatchModal}
              />
            )
          ))}

        {(() => {
          const discardedCards = matchCards.filter(
            (card) => card.discardedLocalResult !== null,
          );
          if (discardedCards.length === 0) return null;
          return (
            <DiscardedResultModal
              cards={discardedCards}
              entrantById={entrantById}
              onAcknowledge={() => void acknowledgeDiscardedResults()}
            />
          );
        })()}

        {finalMatchNotice && (
          <FinalMatchNoticeModal
            notice={finalMatchNotice}
            card={matchCards.find(
              (card) => card.id === finalMatchNotice.matchCardId,
            )}
            entrantById={entrantById}
            onAcknowledge={() => void acknowledgeFinalMatchNotice()}
          />
        )}
      </div>
    </TableAdditionContext.Provider>
  );
}
