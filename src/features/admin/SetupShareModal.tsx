import qrcode from "qrcode-generator";
import { useEffect, useMemo, useState } from "react";
import { Modal } from "../../components/index.js";
import {
  buildSetupUrl,
  buildShareText,
  createSetupShare,
  formatExpiryTime,
} from "../../domain/rules/setupShare.js";
import type { Notice } from "../../domain/schemas/notice.js";
import type { SetupShare } from "../../domain/schemas/setupShare.js";
import type { StartggIntegrationConfig } from "../../domain/schemas/startggConfig.js";
import { getNotice } from "../../infra/storage/adminRepository.js";

interface SetupShareModalProps {
  config: StartggIntegrationConfig;
  onClose: () => void;
}

/**
 * 010-usability-signifiers: 進行ルールを載せると URL が長くなり QR コードに
 * 入りきらないことがある。読み取りやすい長さを超える・生成に失敗する場合は
 * null を返し、リンクのコピーだけで渡す。
 */
const MAX_QR_URL_LENGTH = 1500;

interface QrCells {
  size: number;
  cells: { row: number; col: number }[];
}

function buildQrCells(text: string): QrCells | null {
  if (text.length > MAX_QR_URL_LENGTH) return null;
  try {
    const qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    const count = qr.getModuleCount();
    const dark: { row: number; col: number }[] = [];
    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) {
        if (qr.isDark(row, col)) dark.push({ row, col });
      }
    }
    return { size: count, cells: dark };
  } catch {
    return null;
  }
}

/** QRコードを、ライブラリの文字列出力を使わずにReactの要素として描く。 */
function QrCodeSvg({ qr }: { qr: QrCells }) {
  const { size, cells } = qr;
  // 周囲に4セル分の余白(quiet zone)を取る。
  const margin = 4;
  const total = size + margin * 2;
  return (
    <svg
      className="setup-share-qr"
      viewBox={`0 0 ${total} ${total}`}
      role="img"
      aria-label="設定を受け取るためのQRコード"
      shapeRendering="crispEdges"
    >
      <rect width={total} height={total} fill="#fff" />
      {cells.map(({ row, col }) => (
        <rect
          key={`${row}-${col}`}
          x={col + margin}
          y={row + margin}
          width={1}
          height={1}
          fill="#000"
        />
      ))}
    </svg>
  );
}

function formatRemaining(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}分${seconds}秒`;
}

type CopyState = "idle" | "copied" | "failed";

/**
 * 008-multi-device-setup: 設定済みの端末から、他の端末へトークンと大会・
 * イベント・フェーズを渡す画面(contracts/setup-share.md)。QRコードと
 * リンクのコピーを出し、有効期限(10分)と残り時間を明示する
 * (spec FR-003・FR-009a・FR-009b)。閉じたら渡す設定は破棄する(FR-008)。
 */
export function SetupShareModal({ config, onClose }: SetupShareModalProps) {
  const [notice, setNotice] = useState<Notice | null>(null);
  const [share, setShare] = useState<SetupShare | null>(() =>
    createSetupShare(config, new Date()),
  );

  // 010-usability-signifiers: 進行ルール・案内文も一緒に渡す(読み込めたら
  // 作り直す)。
  useEffect(() => {
    let cancelled = false;
    if (!config.tournamentSlug) return;
    getNotice(config.tournamentSlug).then((loaded) => {
      if (cancelled || !loaded) return;
      setNotice(loaded);
      setShare(createSetupShare(config, new Date(), loaded));
    });
    return () => {
      cancelled = true;
    };
  }, [config]);
  const [now, setNow] = useState(() => Date.now());
  const [copyState, setCopyState] = useState<CopyState>("idle");

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const url = useMemo(
    () =>
      share
        ? buildSetupUrl(
            `${window.location.origin}${import.meta.env.BASE_URL}`,
            share,
          )
        : null,
    [share],
  );

  const qr = useMemo(() => (url ? buildQrCells(url) : null), [url]);
  const remainingMs = share ? new Date(share.expiresAt).getTime() - now : 0;
  const expired = remainingMs <= 0;

  function regenerate() {
    setShare(createSetupShare(config, new Date(), notice));
    setNow(Date.now());
    setCopyState("idle");
  }

  async function copyLink() {
    if (!share || !url) return;
    try {
      await navigator.clipboard.writeText(buildShareText(share, url));
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }

  return (
    <Modal
      title="他の端末に設定を渡す"
      onClose={onClose}
      className="setup-share-modal"
    >
      {!share || !url ? (
        <p role="alert">
          この端末の初期設定が終わっていないため、設定を渡せません。
        </p>
      ) : expired ? (
        <div className="setup-share-expired">
          <p role="alert">
            有効期限が切れました。もう一度渡す場合は表示し直してください。
          </p>
          <button type="button" className="btn primary" onClick={regenerate}>
            表示し直す
          </button>
        </div>
      ) : (
        <>
          <output className="setup-share-expiry">
            ⏱ この QR コード・リンクは {formatExpiryTime(share)}{" "}
            まで(10分間)有効です。残り{" "}
            <span className="mono">{formatRemaining(remainingMs)}</span>
          </output>
          {qr ? (
            <QrCodeSvg qr={qr} />
          ) : (
            <p role="alert" className="setup-share-no-qr">
              進行ルールが長いため QR
              コードに入りません。「リンクをコピー」でリンクを送ってください。
            </p>
          )}
          <p>受け取る端末のカメラで読み取ってください。</p>
          <p className="note-line">
            トークンと大会・イベント・フェーズ({share.tournamentName} /{" "}
            {share.eventName} / {share.phaseName})を渡します。担当するプールは
            受け取った端末で選びます。トークンが含まれるため、関係のない人に
            見せたり送ったりしないでください。
          </p>
          <button type="button" className="btn" onClick={copyLink}>
            リンクをコピー
          </button>
          {copyState === "copied" && (
            <output>コピーしました(有効期限つき)</output>
          )}
          {copyState === "failed" && (
            <label className="setup-share-copy-fallback">
              コピーできませんでした。次の文面を選択してコピーしてください。
              <textarea
                readOnly
                value={buildShareText(share, url)}
                rows={4}
                onFocus={(event) => event.currentTarget.select()}
              />
            </label>
          )}
        </>
      )}
    </Modal>
  );
}
