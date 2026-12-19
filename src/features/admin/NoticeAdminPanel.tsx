import { useEffect, useState } from "react";
import { getStartggConfig } from "../../infra/storage/adminRepository.js";
import {
  fetchEventRulesBody,
  saveNoticeSettings,
} from "../notice/noticeSync.js";
import { useNotice } from "../notice/useNotice.js";

type Status = { tone: "info" | "error"; text: string } | null;

/**
 * 010-usability-signifiers(#2・#3): 対象大会の進行ルールと、予選の最後の
 * 対戦の説明(勝者側・敗者側)を記入する(contracts/ui.md「管理画面『06
 * 進行ルール』」)。進行ルールは「Rules読込」で start.gg の対象イベントの
 * Rules 欄から取り込める(入力欄に入れるだけで、保存するまで確定しない)。
 */
export function NoticeAdminPanel() {
  const { notice, loading } = useNotice();
  const [tournamentSlug, setTournamentSlug] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [savedBody, setSavedBody] = useState("");
  const [winnersMessage, setWinnersMessage] = useState("");
  const [losersMessage, setLosersMessage] = useState("");
  const [rulesStatus, setRulesStatus] = useState<Status>(null);
  const [messagesStatus, setMessagesStatus] = useState<Status>(null);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    getStartggConfig().then((config) =>
      setTournamentSlug(config?.tournamentSlug ?? null),
    );
  }, []);

  useEffect(() => {
    if (loading) return;
    setBody(notice?.body ?? "");
    setSavedBody(notice?.body ?? "");
    setWinnersMessage(notice?.winnersFinalMessage ?? "");
    setLosersMessage(notice?.losersFinalMessage ?? "");
  }, [notice, loading]);

  if (!tournamentSlug) {
    return (
      <p role="alert">
        対象の大会が未設定です。先に「01 初期化」で大会を選んでください。
      </p>
    );
  }
  const slug = tournamentSlug;

  async function importRules() {
    if (body !== savedBody && body.trim() !== "") {
      const ok = window.confirm(
        "入力欄の保存していない内容を、start.gg の Rules で置き換えますか?",
      );
      if (!ok) return;
    }
    setImporting(true);
    setRulesStatus(null);
    try {
      const rules = await fetchEventRulesBody();
      if (rules.trim() === "") {
        setRulesStatus({
          tone: "error",
          text: "start.gg の対象イベントの Rules 欄が空です。",
        });
        return;
      }
      setBody(rules);
      setRulesStatus({
        tone: "info",
        text: "Rules を読み込みました。内容を確認して「保存」を押してください。",
      });
    } catch (error) {
      setRulesStatus({
        tone: "error",
        text: `Rules を読み込めませんでした: ${
          error instanceof Error ? error.message : String(error)
        }`,
      });
    } finally {
      setImporting(false);
    }
  }

  async function saveRules() {
    await saveNoticeSettings(slug, { body });
    setSavedBody(body);
    setRulesStatus({ tone: "info", text: "進行ルールを保存しました。" });
  }

  async function saveMessages() {
    await saveNoticeSettings(slug, {
      winnersFinalMessage: winnersMessage,
      losersFinalMessage: losersMessage,
    });
    setMessagesStatus({ tone: "info", text: "案内文を保存しました。" });
  }

  return (
    <section className="notice-admin-panel">
      <h3>進行ルール</h3>
      <p className="note-line">
        進行担当者がツールを開いたときに最初に表示され、選手への説明にも使います。
      </p>
      <label className="notice-admin-field">
        <span className="sr-only">進行ルール</span>
        <textarea
          aria-label="進行ルール"
          rows={10}
          value={body}
          onChange={(event) => {
            setBody(event.target.value);
            setRulesStatus(null);
          }}
        />
      </label>
      <div className="notice-admin-actions">
        <div>
          <button type="button" onClick={importRules} disabled={importing}>
            {importing ? "読込中…" : "Rules読込"}
          </button>
          <p className="note-line">
            start.gg の対象イベントの Rules
            欄の内容を入力欄に読み込みます。保存するまで確定しません。
          </p>
        </div>
        <button type="button" className="btn primary" onClick={saveRules}>
          保存
        </button>
      </div>
      {rulesStatus && (
        <p
          role={rulesStatus.tone === "error" ? "alert" : "status"}
          className={rulesStatus.tone === "error" ? "table-add-error" : ""}
        >
          {rulesStatus.text}
        </p>
      )}

      <h3>予選の最後の対戦が終わったときの案内</h3>
      <p className="note-line">
        プール内の勝者側・敗者側それぞれの最後の対戦の結果を入力したときに、ポップアップで表示します。空欄なら表示しません。
      </p>
      <label className="notice-admin-field">
        予選勝者側最終マッチ後説明
        <textarea
          rows={3}
          value={winnersMessage}
          onChange={(event) => {
            setWinnersMessage(event.target.value);
            setMessagesStatus(null);
          }}
        />
      </label>
      <label className="notice-admin-field">
        予選敗者側最終マッチ後説明
        <textarea
          rows={3}
          value={losersMessage}
          onChange={(event) => {
            setLosersMessage(event.target.value);
            setMessagesStatus(null);
          }}
        />
      </label>
      <button type="button" className="btn primary" onClick={saveMessages}>
        案内文を保存
      </button>
      {messagesStatus && <output>{messagesStatus.text}</output>}
    </section>
  );
}
