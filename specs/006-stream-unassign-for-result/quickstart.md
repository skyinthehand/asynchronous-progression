# Quickstart: 配信台を強制的に外して結果入力する

## 自動テスト

```bash
npm run lint
npm run build
npm test
```

追加・変更するテスト(期待する結果):

- `tests/unit/domain/rules/streamLock.test.ts`: data-model.md の判定表どおり。
  `canOverrideStream`は未着手・呼び出し中だけ true、進行中・確定済み・readOnly・
  プレビューでは false。上書きした対戦はバッジが出ない。
- `tests/contract/startgg-operations.test.ts`: `fetchPoolDetail`が`streamId`を返す。
- `tests/unit/features/streamOverride/overrideStream.test.ts`: contracts の 1〜6
  (トークン無し・一覧の取得失敗・一覧に無い対戦台・start.gg側で確定済み・割り当て失敗・
  成功時の保存内容)。
- `tests/integration/features/stream-override.test.tsx`:
  - 配信予定のカードをタップ → 強い警告のモーダルとリマインド文言が出る(US1-1、US2-1)。
  - 選択肢に start.gg 未登録の対戦台が出ない。対戦台を選ぶまで「外して続ける」が押せない
    (US1-6)。
  - 対戦台を選んで外す → `assignStationToSet`が呼ばれ、通常の編集モーダルが開き、結果を
    入力できる(US1-2)。キャンセル → 何も変わらない(US1-3)。
  - 割り当て失敗・電波が無い → 理由が出てロックのまま(US2-3)。
  - start.gg側で確定済み → 上書きしない(US2-4)。
  - 配信中(進行中)のカードはタップしても何も開かない(US2-2)。
  - 上書き後の同期で start.gg 側に同じ配信が残っていてもロックされない/別の配信に
    なったらロックされる/配信が外れたら上書きの記録が消える(US1-4、FR-005a)。
- 既存の`tests/integration/features/stream-lock.test.tsx`が変わらず通る(上書きして
  いない配信の対戦は従来どおりロック)。

## シナリオ0: start.gg の挙動の確認(要承認)

start.gg のテスト大会に書き込むため、**実施前にユーザーの承認を得る**。

1. テスト大会で、ある対戦に配信を割り当てる(start.gg の画面で)。
2. 本ツールの確認モーダルから、対戦台を選んで上書きする。
3. start.gg の画面で、その対戦の配信の割り当てが外れたか・残ったかを記録し、
   research.md #1 に書き足す(どちらでも本ツールの動きは同じ。research #2)。
4. 007 の`upsertStation`の確認(007 quickstart シナリオ0)も、このとき合わせて行う。

## シナリオ1: 画面での確認

1. `npm run dev`で起動し、配信を割り当てた未着手の対戦をタップする。
   → 赤い枠の確認モーダルにリマインド文言が出る。
2. 対戦台を選んで「外して続ける」。→ 通常の編集モーダルが開き、結果を入力できる。
   カードの「配信予定」バッジが消え、次の同期のあともロックされない。
