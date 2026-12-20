# Quickstart: 試合の呼び出し順の見直し

## 自動テスト

```bash
npm run lint
npm run build
npm test
```

追加・変更するテスト(期待する結果):

- `tests/unit/domain/rules/callOrder.test.ts`(新規): `roundStage`が W1=1, L1=2, W2=3, L2=4,
  L3=5, W3=6, L4=7 になる/`computeCallableAt`が出場元の完了時刻の遅いほうになり、出場元が無い・
  完了時刻が無い枠は 0 として扱う。
- `tests/unit/domain/rules/nextMatchSuggestion.test.ts`(書き直し): 先に呼べる状態になった
  勝者側の対戦が、あとから呼べる状態になった敗者側の対戦より先に出る(US1-2)/同時なら段の
  小さい対戦が先(US1-4)/段も同じなら組合せ図で上が先/離席中の選手がいる対戦は最後
  (既存どおり)/対象外の対戦(未確定・配信台)は出ない(既存どおり)。
- `tests/contract/startgg-operations.test.ts`: `completedAt`(UNIX 秒)が ISO 文字列になる。
  項目が無ければ null。
- `tests/unit/features/sync/`: マージでローカルの`completedAt`が優先され、無ければ start.gg の
  値、未完了に戻れば null。
- 結果を確定すると`completedAt`が入り、修正しても変わらない(既存の結果入力の結合テストに追加)。

## シミュレーションの再現

```bash
cd specs/009-call-order-fairness/simulation
python3 -I table.py
```

今の決め方・ラウンド対応順・先着順の比較表が出る(Issue #1 のコメントの元データ)。

## 画面での確認

1. `npm run dev`で起動し、テスト大会のプールで勝者側の対戦の結果を入力する。
2. 続けて敗者側の対戦の結果を入力し、勝者側・敗者側の両方に呼べる対戦がある状態にする。
3. 対戦台が空いたときの「次戦候補」で、先に呼べる状態になった(先に結果を入力した側の)対戦が
   提示される。
