import { screen } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

/** 上部の「メニュー」を開いて項目を押す(担当するプールを設定済みの画面)。 */
export async function selectMenu(user: UserEvent, name: string) {
  await user.click(await screen.findByRole("button", { name: "メニュー" }));
  await user.click(await screen.findByRole("button", { name }));
}

/**
 * 管理画面を開く。担当するプールが未設定の画面ではボタンが直接出ていて、
 * 設定済みの画面ではメニューの中にある。
 */
export async function openAdmin(user: UserEvent) {
  const button = await screen.findByRole("button", {
    name: /^(メニュー|管理画面)$/,
  });
  await user.click(button);
  if (button.textContent !== "管理画面") {
    await user.click(await screen.findByRole("button", { name: "管理画面" }));
  }
}

/** 呼び出しのモーダルから、呼び出さずに結果の入力に進む。 */
export async function skipToResultEntry(user: UserEvent) {
  await user.click(
    await screen.findByRole("button", { name: "呼び出さずに結果を入力する" }),
  );
}

/** 編集モーダルの「状態・対戦台を変える」を開く。 */
export async function openStateAndTable(user: UserEvent) {
  await user.click(
    await screen.findByRole("button", { name: "状態・対戦台を変える" }),
  );
}
