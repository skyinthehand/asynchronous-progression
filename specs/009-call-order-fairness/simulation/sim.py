"""Double-elimination pool call-order simulation (no grand final).

Policies:
  current: distance from each side's final match (larger first), tie -> losers, tie -> top slot
  stage  : round correspondence W1,L1,W2,L2,L3,W3,L4,L5,... earliest first, tie -> top slot
Metric (user's criterion): while player X waits (from finishing previous match, or t=0, until X's
next match starts), how many matches did some single other player start? Want < 2.
"""
import heapq, random, statistics, sys
from collections import defaultdict

BYE = None
MODE = "callable"

def seed_order(p):
    order = [1]
    while len(order) < p:
        n = len(order) * 2
        order = [x for s in order for x in (s, n + 1 - s)]
    return order

def build(n):
    p = 1
    while p < n: p *= 2
    m = p.bit_length() - 1
    matches = {}  # id -> dict
    def add(mid, side, rnd, idx, srcs):
        matches[mid] = dict(id=mid, side=side, rnd=rnd, idx=idx, srcs=srcs, ent=[None, None], filled=[False, False], winner=None, loser=None, done=False)
    # srcs: list of 2 entries: ("seed", s) | ("W", mid) | ("L", mid)
    order = seed_order(p)
    for i in range(p // 2):
        add(("W", 1, i), "W", 1, i, [("seed", order[2*i]), ("seed", order[2*i+1])])
    for r in range(2, m + 1):
        for i in range(p >> r):
            add(("W", r, i), "W", r, i, [("W", ("W", r-1, 2*i)), ("W", ("W", r-1, 2*i+1))])
    # losers
    lrounds = 2 * (m - 1)
    cnt = p // 4
    for i in range(cnt):
        add(("L", 1, i), "L", 1, i, [("L", ("W", 1, 2*i)), ("L", ("W", 1, 2*i+1))])
    for k in range(2, lrounds + 1):
        if k % 2 == 0:
            wr = k // 2 + 1
            nw = p >> wr
            for i in range(cnt):
                # reverse order of drop-ins on alternate rounds to avoid rematches
                j = (cnt - 1 - i) if (k // 2) % 2 == 1 else i
                add(("L", k, i), "L", k, i, [("W", ("L", k-1, i)), ("L", ("W", wr, j % nw))])
        else:
            cnt //= 2
            for i in range(cnt):
                add(("L", k, i), "L", k, i, [("W", ("L", k-1, 2*i)), ("W", ("L", k-1, 2*i+1))])
    return matches, p, m, lrounds

def stage(mt):
    s, r = mt["side"], mt["rnd"]
    if s == "W":
        return 1 if r == 1 else 3 * (r - 1)
    if r == 1: return 2
    if r % 2 == 0: return 3 * (r // 2) + 1   # L_{2q-2} with q=r/2+1 -> 3(q-1)+1
    return 3 * ((r - 1) // 2) + 2           # L_{2q-1} with q=(r+1)/2 -> 3(q-1)+2

def distances(matches, m, lrounds):
    # reverse edges: card -> its source cards; BFS from the final of each side
    dist = {}
    q = []
    for mid in (("W", m, 0), ("L", lrounds, 0)):
        if mid in matches:
            dist[mid] = 1; q.append(mid)
    h = 0
    while h < len(q):
        cur = q[h]; h += 1
        for kind, ref in matches[cur]["srcs"]:
            if kind == "seed": continue
            if ref not in dist:
                dist[ref] = dist[cur] + 1; q.append(ref)
    return dist

def simulate(n, tables, policy, rng=None):
    matches, p, m, lrounds = build(n)
    dist = distances(matches, m, lrounds)
    # dependents
    dep = defaultdict(list)
    for mid, mt in matches.items():
        for slot, (kind, ref) in enumerate(mt["srcs"]):
            if kind != "seed":
                dep[ref].append((mid, slot, kind))
    def fill(mid, slot, val):
        mt = matches[mid]; mt["ent"][slot] = val; mt["filled"][slot] = True
    def resolve(mid, winner, loser, now):
        mt = matches[mid]; mt["winner"], mt["loser"], mt["done"] = winner, loser, True
        for dmid, slot, kind in dep[mid]:
            fill(dmid, slot, winner if kind == "W" else loser)
            autoresolve(dmid, now)
    def autoresolve(mid, now):
        mt = matches[mid]
        if mt["done"] or not all(mt["filled"]): return
        a, b = mt["ent"]
        if a is BYE or b is BYE:
            w = a if b is BYE else b
            resolve(mid, w, BYE, now)
    for mid, mt in matches.items():
        for slot, (kind, ref) in enumerate(mt["srcs"]):
            if kind == "seed":
                fill(mid, slot, ref if ref <= n else BYE)
    for mid in list(matches):
        autoresolve(mid, 0.0)

    ready_at = {pl: 0.0 for pl in range(1, n + 1)}
    starts = []          # (time, players tuple)
    waits = []           # (player, ready, start, side)
    running = []         # heap (end, mid)
    free = tables
    now = 0.0
    def key(mt):
        a, b = mt["ent"]
        earliest = min(ready_at[a], ready_at[b])
        if policy == "stage":
            return (stage(mt), mt["idx"])
        if policy == "fifo":
            return (earliest, stage(mt), mt["idx"])
        if policy == "fifo_call":
            return (max(ready_at[a], ready_at[b]), stage(mt), mt["idx"])
        if policy == "stage_fifo":
            return (stage(mt), earliest, mt["idx"])
        d = dist.get(mt["id"], 0)
        return (-d, 0 if mt["side"] == "L" else 1, mt["idx"])
    started = set()
    while True:
        eligible = [mt for mt in matches.values() if not mt["done"] and mt["id"] not in started
                    and all(mt["filled"]) and mt["ent"][0] is not BYE and mt["ent"][1] is not BYE]
        eligible.sort(key=key)
        while free > 0 and eligible:
            mt = eligible.pop(0)
            started.add(mt["id"]); free -= 1
            a, b = mt["ent"]
            callable_since = max(ready_at[a], ready_at[b])
            for pl in (a, b):
                waits.append((pl, callable_since if MODE == "callable" else ready_at[pl], now, mt["side"], mt["id"]))
            starts.append((now, (a, b)))
            dur = 1.0 if rng is None else rng.uniform(0.6, 1.4)
            heapq.heappush(running, (now + dur, mt["id"]))
        if not running: break
        now, mid = heapq.heappop(running)
        finishing = [mid]
        while running and running[0][0] == now:
            finishing.append(heapq.heappop(running)[1])
        for fm in finishing:
            mt = matches[fm]; a, b = mt["ent"]
            w, l = (a, b) if (rng or random).random() < 0.5 else (b, a)
            ready_at[a] = ready_at[b] = now
            free += 1
            resolve(fm, w, l, now)
    # metric
    worst_per_wait = []
    for pl, ready, start, side, mid in waits:
        cnt = defaultdict(int)
        for t, pls in starts:
            if ready <= t < start and pl not in pls:
                for q in pls: cnt[q] += 1
        worst_per_wait.append((max(cnt.values()) if cnt else 0, side, start - ready, pl, mid))
    return now, worst_per_wait

def run(n, tables, policy, seeds, randomized):
    makespans, viol, worst, maxwaitW, maxwaitL, total = [], 0, 0, [], [], 0
    for s in range(seeds):
        rng = random.Random(s * 7919 + n * 31 + tables)
        span, ww = simulate(n, tables, policy, rng if randomized else None)
        if not randomized:
            random.seed(s)
        makespans.append(span)
        total += len(ww)
        viol += sum(1 for w in ww if w[0] >= 2)
        worst = max(worst, max(w[0] for w in ww))
        maxwaitW.append(max((w[2] for w in ww if w[1] == "W"), default=0))
        maxwaitL.append(max((w[2] for w in ww if w[1] == "L"), default=0))
    return dict(span=statistics.mean(makespans), viol=viol / total, worst=worst,
                wW=statistics.mean(maxwaitW), wL=statistics.mean(maxwaitL))

if __name__ == "__main__":
    randomized = len(sys.argv) > 1 and sys.argv[1] == "rand"
    MODE = sys.argv[3] if len(sys.argv) > 3 else "callable"
    policies = sys.argv[2].split(",") if len(sys.argv) > 2 else ["current", "stage", "fifo"]
    seeds = 100 if randomized else 30
    print(f"{'N':>3} {'T':>2} | {'policy':10} | {'終了':>5} | {'2回以上':>6} | {'最悪':>3} | {'最大待ちW':>6} | {'最大待ちL':>6}")
    for n in (8, 12, 16, 20, 24, 32, 40, 48, 64):
        for tables in sorted({max(2, n // 8), max(2, n // 6), max(2, n // 4), n // 2}):
            for policy in policies:
                r = run(n, tables, policy, seeds, randomized)
                print(f"{n:>3} {tables:>2} | {policy:10} | {r['span']:5.1f} | {r['viol']*100:5.1f}% | {r['worst']:>3} | {r['wW']:6.2f} | {r['wL']:6.2f}")
        print()
