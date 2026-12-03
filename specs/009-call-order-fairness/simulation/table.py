import random, statistics, sys
sys.path.insert(0, ".")
import sim
SEEDS = 100
policies = [("current", "今"), ("stage", "A"), ("fifo_call", "先着順")]
rows = []
for n in (8, 12, 16, 20, 24, 32, 40, 48, 64):
    for t in sorted({max(2, n // 8), max(2, n // 6), max(2, n // 4), n // 2}):
        cells = []
        for policy, _ in policies:
            spans, viol, total, worst, wW, wL = [], 0, 0, 0, [], []
            for s in range(SEEDS):
                rng = random.Random(s * 7919 + n * 31 + t)
                span, ww = sim.simulate(n, t, policy, rng)
                spans.append(span)
                total += len(ww); viol += sum(1 for w in ww if w[0] >= 2)
                worst = max(worst, max(w[0] for w in ww))
                wW.append(max((w[2] for w in ww if w[1] == "W"), default=0))
                wL.append(max((w[2] for w in ww if w[1] == "L"), default=0))
            cells.append(f"{statistics.mean(spans):.1f} | {worst} | {viol/total*100:.0f}% | {statistics.mean(wW):.1f} / {statistics.mean(wL):.1f}")
        rows.append(f"| {n} | {t} | " + " | ".join(cells) + " |")
head = "| 人数 | 台数 | " + " | ".join(f"{label} 終了 | {label} 最悪 | {label} 2回以上 | {label} 最大待ち W/L" for _, label in policies) + " |"
sep = "|" + "---|" * (2 + 4 * len(policies))
print(head); print(sep); print("\n".join(rows))
