"""Local daily-bar interpretation of the user's five reference screens.

Source: 摩艾石像, 雪球 https://www.xueqiu.com/5963686890/421620401
Original formulas belong to the author. Not verified against a TongDaXin export.
The caller supplies a chronological series through the observation date, and
same-day cross-sectional RPS values already expressed on the 0–100 scale.
No inference of legal price limits, profit announcements or trade eligibility.

HHV/LLV/MA include today. Tied extrema use the most recent occurrence.
BARSSINCEN(X,15)=0 requires today's hit and no hit on the prior 14 bars.
Dynamic REF offsets are recomputed at each bar. COUNT(X,0) can reach the
entire listing history, which this interface cannot certify. EVERY(X,0) on
the gap day is also ambiguous. Neither can independently establish a hit.
"""

from math import fsum, isfinite


def _valid(value, minimum=0, maximum=float("inf")):
    return (isinstance(value, (float, int)) and not isinstance(value, bool)
            and isfinite(value) and minimum <= value <= maximum)


def _ma(values, n, end):
    return fsum(values[end - n:end]) / n


def _daily(c, rank):
    if rank[120] <= 95.99 and rank[250] <= 95.99:
        return False
    return any(c[t - 1] == max(c[t - 250:t]) for t in range(len(c) - 4, len(c) + 1))


def _pocket(c, h, low, amount, rank):
    end = len(c)
    if max(rank[50], rank[120], rank[250]) < 90 or c[-1] * 100 < c[-2] * 105:
        return False
    if not (amount[-1] == max(amount) or c[-1] * 1000 > c[-2] * 1099
            or amount[-1] > 2 * _ma(amount, 10, len(amount))):
        return False
    ma90, ma100, ma120 = (_ma(c, n, end) for n in (90, 100, 120))
    rising90 = ma90 >= _ma(c, 90, end - 5)
    trend = (
        (c[-1] > ma90 and rising90 and h[-1] >= max(h[-90:]))
        or (c[-1] > ma100 and ma100 >= _ma(c, 100, end - 5)
            and h[-1] >= max(h[-100:]) and rising90)
        or (c[-1] > ma120 and ma120 >= _ma(c, 120, end - 2))
    )
    if not trend:
        return False
    high250 = max(h[-250:])
    breakout = h[-1] >= high250
    low15, low50 = min(low[-15:]), min(low[-50:])
    if not (low15 * 1000 > low50 * 995 or breakout):
        return False
    peak = max(h[-120:])
    since_peak = h[-120:][::-1].index(peak)
    if min(low[-since_peak - 1:]) * 100 <= peak * 54:
        return False
    if not (min(low[-40:]) * 2 > peak or breakout):
        return False
    near_high = h[-1] * 100 > high250 * 88
    fresh_push = (h[-1] * 100 > high250 * 75 and h[-1] >= max(h[-40:])
                  and c[-1] * 100 > c[-2] * 107)
    return (breakout or low15 > low50
            or (low15 == low50 and low15 > min(low[-100:]) and (near_high or fresh_push)))


def _reversal_bar(c, h, low, rank, end):
    if end < 294 or not _has_ranks(rank, 50, 120):
        return None
    if rank[50] <= 87 and rank[120] <= 90:
        return False
    close = c[end - 1]
    strong = max(rank[50], rank[120]) >= 90
    fresh = strong and close >= max(c[end - 70:end])
    low50, low120 = min(low[end - 50:end]), min(low[end - 120:end])
    if not (min(low[end - 20:end]) > low50 or
            (fresh and (low50 > min(low[end - 200:end]) or min(low[end - 30:end]) > low120))):
        return False
    if not ((strong and (close >= max(c[end - 50:end]) or h[end - 1] >= max(h[end - 50:end])))
            or any(h[t - 1] >= max(h[t - 80:t]) for t in range(end - 9, end + 1))):
        return False
    ma120, ma200 = _ma(c, 120, end), _ma(c, 200, end)
    if not (close > _ma(c, 20, end) and close > ma200 and ma120 * 10 > ma200 * 9):
        return False
    slopes = [(ma120 >= _ma(c, 120, end - k), ma200 >= _ma(c, 200, end - k))
              for k in (10, 15)]
    rising = any(any(pair) for pair in slopes)
    both = any(all(pair) for pair in slopes)
    high30 = max(h[end - 30:end])
    if not ((high30 * 100 < low120 * 150 and rising)
            or (high30 * 100 < low120 * 155 and both)
            or (high30 * 100 < low120 * 165 and ma120 > ma200 and rising and fresh)):
        return False
    high5, high120 = max(h[end - 5:end]), max(h[end - 120:end])
    if not ((high5 * 100 > high120 * 85 or (fresh and high5 * 100 > high120 * 80))
            and close * 10 > max(h[end - 10:end]) * 9):
        return False
    for n in (200, 250):
        above, pierced = 0, False
        for t in range(end - 44, end + 1):
            average = _ma(c, n, t)
            above += c[t - 1] > average
            pierced |= low[t - 1] < average
        if (n == 200 and 2 <= above < 45) or (pierced and above > 2):
            return True
    return False


def _reversal(c, h, low, ranks):
    end = len(c)
    today = _reversal_bar(c, h, low, ranks[-1], end)
    if today is not True:
        return today
    complete = True
    for t in range(end - 14, end):
        prior = _reversal_bar(c, h, low, ranks[t - 1], t)
        if prior is True:
            return False
        if prior is None:
            complete = False
    return True if complete else None


def _train(c, h, low, turnover, rank):
    end = len(c)
    if rank[120] + rank[250] <= 185 or turnover >= 10:
        return False
    if c[-1] <= _ma(c, 20, end) or c[-1] * 5 <= max(c[-250:]) * 4:
        return False

    def above(n, days):
        return sum(c[t - 1] > _ma(c, n, t) for t in range(end - days + 1, end + 1))

    if not (above(20, 10) >= 9 or (above(10, 4) >= 3 and above(20, 4) >= 3)):
        return False
    rising20 = all(_ma(c, 20, t) >= _ma(c, 20, t - 1) for t in range(end - 4, end + 1))
    aligned = all(_ma(c, 10, t) >= _ma(c, 20, t) for t in range(end - 4, end + 1))
    today = (_ma(c, 10, end) >= _ma(c, 10, end - 1)
             and _ma(c, 20, end) >= _ma(c, 20, end - 1)
             and _ma(c, 10, end) >= _ma(c, 20, end))
    if not ((rising20 and aligned) or today):
        return False
    if above(250, 30) < 25 or above(200, 30) < 25:
        return False
    window = h[-20:][::-1]
    age = window.index(max(window))
    # The low window excludes the high day unless the high occurred today.
    for t in range(end - age + 1 if age else end - 250 + 20, end + 1):
        recent = h[t - 20:t][::-1]
        peak = max(recent)
        offset = recent.index(peak)
        bottom = min(low[t - offset:t]) if offset else low[t - 1]
        if bottom * 4 < peak * 3:
            return False
    return True if age else None


def _gap(c, h, low, opens):
    """Defaults N=20, ZTB=1. Both paths monitor the last qualifying gap."""
    end = len(c)
    if c[-1] <= max(_ma(c, 50, end), _ma(c, 120, end)):
        return False
    # For each path the dynamic REF(H, BARSLAST(trigger)+1) points at
    # the same pre-gap high until the next trigger of that path.
    unknown = False
    for use_high in (True, False):
        for i in range(end - 1, end - 21, -1):
            if low[i] <= h[i - 1] or c[i] * 100 <= opens[i] * 98:
                continue
            if use_high and c[i] * 100 <= c[i - 1] * 105:
                continue
            if (h[i] if use_high else c[i]) * 1000 < c[i - 1] * 1098:
                continue
            if i == end - 1:
                unknown = True
            elif min(low[i + 1:]) > h[i - 1]:
                return True
            break
    return None if unknown else False


def _has_ranks(rank, *periods):
    return all(_valid(rank.get(n), 0, 100) for n in periods)


def price_tuple(bar):
    # Integer cents protect exact percentage thresholds; preserve sub-cent values.
    def price(x):
        if not _valid(x):
            return None
        cents = round(x*100)
        return cents if abs(cents/100-x) < 1e-8 else x*100
    return tuple(price(bar.get(k)) for k in ("c","h","l","o"))


def evaluate(bars, ranks) -> dict[str, bool | None]:
    """Evaluate at the last bar only. Turnover is a percentage, not a fraction."""
    result = dict.fromkeys(("daily", "pocket", "reversal", "train", "gap"))
    if len(bars) != len(ranks):
        raise ValueError("bars and ranks must be aligned")
    if len(bars) < 120:
        return result
    bars, ranks = bars[-308:], ranks[-308:]
    rank = ranks[-1]
    c,h,low,opens = zip(*(b.get("_cents") or price_tuple(b) for b in bars))
    amount = [bar.get("amount") for bar in bars[-10:]]
    turnover = bars[-1].get("turnover")

    def usable(values):
        return all(_valid(x) and x > 0 for x in values)

    if usable(c[-120:]) and usable(h[-21:]) and usable(low[-20:]) and usable(opens[-20:]):
        result["gap"] = _gap(c, h, low, opens)
    if len(c) < 250 or not usable(c[-250:]):
        return result
    if len(c) >= 254 and usable(c[-254:-250]) and _has_ranks(rank, 120, 250):
        result["daily"] = _daily(c, rank)
    if not usable(h[-250:]) or not usable(low[-250:]):
        return result
    if usable(amount) and _has_ranks(rank, 50, 120, 250):
        result["pocket"] = _pocket(c, h, low, amount, rank)
    if len(c) >= 279 and usable(c[-279:-250]) and _valid(turnover) and _has_ranks(rank, 120, 250):
        result["train"] = _train(c, h, low, turnover, rank)
    if len(c) >= 294 and usable(c[:-250]):
        result["reversal"] = _reversal(c, h, low, ranks)
    return result
