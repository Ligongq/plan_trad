"""Observation-only daily market breadth and cross-sectional screens for Web-Trade."""
from collections import defaultdict
from functools import lru_cache
from itertools import groupby
from threading import Lock
from time import monotonic

from reference_formulas import evaluate, price_tuple
from screen_data import history, snapshot, stock_labels

PERIODS = (20, 50, 120, 250)
SCAN_LOCK = Lock()


def live(b):
    return (not b.get("missing") and b["volume"] > 0 and b["amount"] > 0 and
            0 < b["l"] <= min(b["o"], b["c"]) <= max(b["o"], b["c"]) <= b["h"])


def eligible(rows, day):
    return {code: seq[-1] for code, seq in rows.items() if seq and seq[-1]["date"] == day
            and seq[-1]["is_st"] is False and live(seq[-1])}


@lru_cache(maxsize=8)
def quotes(day, bucket):
    return snapshot(day)


def overview(day, previous=None, dates=()):
    bucket = int(monotonic() // 180)
    raw = quotes(day, bucket)
    today = eligible(raw, day)
    prior = quotes(previous, bucket) if previous else {}
    yesterday = eligible(prior, previous)
    if not today:
        raise ValueError("该日缺少有效的沪深非 ST 行情")
    stocks = {}
    for code, b in today.items():
        old = prior.get(code)
        change = (b["c"] / old[-1]["c"] - 1) * 100 if old and live(old[-1]) else None
        stocks[code] = [b["name"], b["c"], change]
    changes = [row[2] for row in stocks.values() if row[2] is not None]
    trail = []
    if dates:
        for a,bdate in zip(dates,dates[1:]):
            pre = quotes(a,bucket)
            now = eligible(quotes(bdate,bucket),bdate)
            paired = [bar["c"] > pre[k][-1]["c"] for k,bar in now.items() if k in pre and live(pre[k][-1])]
            trail.append(100*sum(paired)/len(paired) if paired else None)
    return dict(trail=trail, date=day, raw=len(raw), st=sum(v[-1]["is_st"] is True for v in raw.values()),
                unknown=sum(v[-1]["is_st"] is None for v in raw.values()),
                count=len(today), amount=sum(b["amount"] for b in today.values()),
                volume=sum(b["volume"] for b in today.values()),
                priorAmount=sum(b["amount"] for b in yesterday.values()) or None,
                up=sum(x > 0 for x in changes), down=sum(x < 0 for x in changes),
                paired=len(changes), stocks=stocks)


def percentiles(values):
    # Descending strength maps to larger scores. Ties share a midpoint rank.
    size = len(values)
    if size < 2:
        return {}
    result = {}
    below = 0
    for _, pairs in groupby(sorted(values), key=lambda pair: pair[0]):
        tied = list(pairs)
        score = 100 * (below + (len(tied) - 1) / 2) / (size - 1)
        for _, code in tied:
            result[code] = score
        below += len(tied)
    return result


def calculate(raw, day):
    # Screen on observed valid bars, not calendar-day offsets. Keep previous
    # ST bars as price history, but never admit ST into that day's ranking.
    series = {}
    cross_sections = defaultdict(list)
    isolated = 0
    for code, seq in raw.items():
        bars = []
        for b in seq:
            if b["date"] > day:
                continue
            if live(b):
                if len(bars) >= 250 and b["is_st"] is False:
                    # Save past ranks before any later conflict resets the series.
                    for n in PERIODS:
                        cross_sections[b["date"], n].append((b["c"] / bars[-n]["c"], code))
                bars.append(b)
            elif b.get("missing") or b["volume"] or b["amount"]:
                bars.clear()
                isolated += 1
        series[code] = bars
    days = sorted({b["date"] for seq in raw.values() for b in seq if b["date"] <= day and live(b)})
    if not days or days[-1] != day:
        raise ValueError("观察日缺少可用日线")
    marked_days = set(days[-8:])
    chart_days = days[-45:]
    rankings = defaultdict(dict)
    for (date, n), values in cross_sections.items():
        if date < chart_days[0]:
            continue
        for code, rank in percentiles(values).items():
            rankings[code, date][n] = rank
    pool = eligible(series, day)
    rows = []
    for code, b in pool.items():
        bars = [dict(bar,_cents=price_tuple(bar)) for bar in series[code][-315:]]
        aligned = [rankings.get((code, row["date"]), {}) for row in bars]
        flags = evaluate(bars, aligned)
        marks = {}
        for t in range(len(bars)-1, max(-1, len(bars)-9), -1):
            row = bars[t]
            if row["date"] not in marked_days or row["is_st"] is not False:
                continue
            prior = flags if t == len(bars)-1 else evaluate(bars[:t+1], aligned[:t+1])
            hits = [key for key, value in prior.items() if value is True]
            if hits:
                marks[row["date"]] = hits
        rows.append(dict(code=code, name=b["name"], close=b["c"], bars=len(series[code]),
                         ranks={k: round(v, 4) for k, v in aligned[-1].items()},
                         # Tenths for display only. Never round the formula inputs.
                         trend=[[round(r[n]*10) for n in PERIODS] if r else None
                                for r in (rankings.get((code,d)) for d in chart_days)],
                         flags=flags, marks=marks))
    rows.sort(key=lambda r: (-r["ranks"].get(120, -1), r["code"]))
    return dict(date=day, count=len(pool), isolated=isolated, rankCount=len(cross_sections[day, 250]),
                firstMark=min(marked_days), chartDays=chart_days, rows=rows)


@lru_cache(maxsize=3)
def _cached(day, bucket):
    result = calculate(history(day), day)
    labels = stock_labels(int(monotonic() // 3600))
    for row in result["rows"]:
        row["tags"] = labels.get(row["code"], {})
    return result


def screen(day):
    with SCAN_LOCK:
        return _cached(day, int(monotonic() // 900))

