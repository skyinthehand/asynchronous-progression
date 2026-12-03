# Data Model: 試合の呼び出し順の見直し

## MatchCard(`src/domain/schemas/matchCard.ts`)

### 追加: `completedAt: string | null`(ISO 8601、既定値 null)

- その対戦の結果が確定した時刻。既定値つきのため既存データはそのまま読め、`DB_VERSION`は
  据え置く。
- 付くとき: 本ツールで結果を確定したとき(その時刻)/同期で start.gg のセットの
  `completedAt`を取り込んだとき(ローカルに無い場合のみ)。
- 変わらないとき: 結果の修正。
- 消えるとき: start.gg 側で未完了に戻ったことを同期で取り込んだとき。

## 呼べる状態になった時刻(導出、保存しない)

```text
callableAt(card, cardById) =
  max(sourceCompletedAt(card.entrant1SourceMatchId), sourceCompletedAt(card.entrant2SourceMatchId))
sourceCompletedAt(id) = id が null、または cardById[id] が無い/completedAt が null → 0
                        それ以外 → Date.parse(cardById[id].completedAt)
```

## 段(導出)

`roundStage(card)`: research #4 の式。`bracketSide`が WINNERS/LOSERS 以外のカードは
`Math.abs(round)`。

## 候補の並び(`computeNextMatchSuggestions`の比較)

1. 離席中の選手がいる対戦は最後(既存どおり)
2. `callableAt`が早い順
3. `roundStage`が小さい順
4. 組合せ図の縦位置(`bracketLayout`の slot)が小さい順(既存どおり)
5. `round`→`identifier`(既存の最終的な並び)
