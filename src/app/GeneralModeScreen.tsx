import { PoolProgressScreen } from "../features/pool-progress/PoolProgressScreen.js";
import { useAppMode } from "./router.js";

/** 進行担当者向けの一般モード画面。 */
export function GeneralModeScreen() {
  const { enterAdminMode } = useAppMode();
  return (
    <div className="screen general-mode-screen">
      <PoolProgressScreen onOpenAdmin={enterAdminMode} />
    </div>
  );
}
