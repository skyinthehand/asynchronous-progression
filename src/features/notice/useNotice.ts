import { useEffect, useState } from "react";
import type { Notice } from "../../domain/entities/notice.js";
import {
  getNotice,
  getStartggConfig,
} from "../../infra/storage/adminRepository.js";

interface UseNoticeResult {
  notice: Notice | null;
  /** trueの間は、まだキャッシュも同期結果も得られていない可能性がある。 */
  loading: boolean;
}

/** 進行ルール・案内文(本ツールの設定)を読み込む共有フック。 */
export function useNotice(): UseNoticeResult {
  const [notice, setNotice] = useState<Notice | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const config = await getStartggConfig();
      if (config?.tournamentSlug) {
        const cached = await getNotice(config.tournamentSlug);
        if (!cancelled && cached) {
          setNotice(cached);
        }
      }
      // 010-usability-signifiers(#3): start.gg からの自動の取り込みはしない
      // (進行ルールは管理画面で記入する)。
      if (!cancelled) {
        setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  return { notice, loading };
}
