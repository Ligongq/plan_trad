"""Independent price/volume replay checks for the 2026-12-21 to 25 sample.

After capture_leadership.py, run python tests/check_lead_facts.py. The later
peer observations are retrospective only and never feed the as-of metrics.
"""
import hashlib
import json
from decimal import Decimal
from pathlib import Path


DIR = Path(__file__).resolve().parents[1] / "runtime" / "leadership-validation"
ETF = "sh510300"
TARGETS = ("sz002104", "sz002268", "sh603232")
DATES = [f"2026-12-{day}" for day in range(21, 26)]


def result(x):
    return float(round(x, 8))


def verify(raw):
    data = json.loads(raw, parse_float=Decimal, parse_int=Decimal)
    # Independently parse the local static membership. ChiNext and STAR are
    # outside the main-board replay, even when present in the source CSV.
    names = {}
    for line in data["groups"].splitlines():
        cols = line.split(",")
        if cols[0].strip() != "网络安全":
            continue
        code = cols[2].strip()
        if code.startswith(("600", "601", "603", "605", "000", "001", "002", "003")):
            names[("sh" if code.startswith("6") else "sz") + code] = cols[3].strip()
    if len(names) != 6 or not all(code in names for code in TARGETS):
        raise ValueError("The previously verified six-stock membership has changed")
    rows = {k: dict(data["rows"][k]) for k in [*names, ETF]}
    calendar = sorted(d for d in rows[ETF] if d <= DATES[-1])
    if calendar[-5:] != DATES or len(calendar) < 13:
        raise ValueError("ETF observation dates or warmup missing")
    for code, prices in rows.items():
        for d in calendar[-13:]:
            bar = prices.get(d, {})
            if bar.get("status") != "ok" or (code != ETF and bar.get("is_st") is not False):
                raise ValueError(f"Cannot certify the sample at {code} {d}")

    def close(code, i):
        return rows[code][calendar[i]]["c"]

    def change(code, start, end):
        return (close(code, end) / close(code, start) - 1) * 100

    asof, follow = [], []
    for day in DATES:
        i = calendar.index(day)
        last5 = calendar[i-4:i+1]
        money = {k: sum(rows[k][d]["amount"] for d in last5) for k in names}
        for k in TARGETS:
            peers = [code for code in names if code != k]
            ret = change(k, i-1, i)
            v5 = sum(rows[k][d]["volume"] for d in calendar[i-5:i]) / Decimal(5)
            prev_high = max(close(k, j) for j in range(i-5, i))
            above_ma = [
                close(k, n)*5 >= sum(close(k, t) for t in range(n-4, n+1))
                for n in range(i-4, i+1)
            ]
            asof.append({
                "day": day, "code": k, "name": names[k],
                "return_pct": result(ret), "return_5d_pct": result(change(k, i-5, i)),
                "volume_over_prior5": result(rows[k][day]["volume"]/v5),
                "close": result(close(k, i)), "prior5_max_close": result(prev_high),
                "breakout": close(k, i) > prev_high,
                "peer_excess_pp": result(ret-sum(change(p, i-1, i) for p in peers)/len(peers)),
                "closes_at_or_above_ma5": sum(above_ma),
                "amount_share_5d_pct": result(100*money[k]/sum(money.values())),
            })
            for lag in (1, 2):
                if i+lag >= len(calendar):
                    continue
                base = change(ETF, i, i+lag)
                hits = [p for p in peers if change(p, i, i+lag) > max(0, base)]
                follow.append({
                    "start": day, "known_on": calendar[i+lag], "lag": lag,
                    "exclude": k, "name": names[k], "etf_pct": result(base),
                    "peer_count": len(peers), "hits": hits,
                    "advancing_and_outperforming_pct": 100*len(hits)/len(peers),
                })
    # Test the three observed hand-offs without relying on the JS topic scorer.
    memberships = {}
    for line in data["groups"].splitlines():
        cols = [v.strip() for v in line.split(",")]
        if len(cols) < 6:
            continue
        code = cols[2]
        if code.startswith(("600", "601", "603", "605", "000", "001", "002", "003")):
            memberships.setdefault(cols[0], set()).add(("sh" if code.startswith("6") else "sz")+code)
    events = []
    for day, left, right in [
        ("2026-10-12", "电网主设备", "AI传媒"),
        ("2026-10-23", "AI软件", "机器人"),
        ("2026-11-10", "AI传媒", "商业航天"),
        ("2026-11-23", "昇腾", "DeepSeek"),
        ("2026-12-16", "汽车汽配", "机器人"),
    ]:
        a, b = memberships[left], memberships[right]
        origin = calendar[calendar.index(day)-2]
        def breadth(ids):
            prices = [dict(data["rows"][k]) for k in sorted(ids)]
            pairs = [(p.get(origin, {}), p.get(day, {})) for p in prices]
            valid = [(x, y) for x, y in pairs if all(
                v.get("status") == "ok" and v.get("is_st") is False for v in (x,y))]
            return [sum(y["c"] > x["c"] for x,y in valid), len(valid)]
        events.append(dict(day=day, left=left, right=right, shared=len(a & b),
                           old=breadth(a-b), new=breadth(b-a)))
    return {"relay":events, "sha256": hashlib.sha256(raw).hexdigest(), "members": names,
            "asof": asof, "retrospective_follow": follow}


if __name__ == "__main__":
    output = verify((DIR / "quotes.json").read_bytes())
    (DIR / "independent-facts.json").write_text(
        json.dumps(output, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
    for r in output["asof"]:
        later = [int(x["advancing_and_outperforming_pct"]) for x in output["retrospective_follow"]
                 if x["start"] == r["day"] and x["exclude"] == r["code"]]
        print(r["day"], r["name"], round(r["return_pct"], 2), round(r["volume_over_prior5"], 2),
              r["breakout"], round(r["peer_excess_pp"], 2), r["closes_at_or_above_ma5"],
              round(r["amount_share_5d_pct"], 2), later)
