"""Capture the local Web-Trade replay universe, including its benchmark.

Run from the integration checkout: python tests/capture_leadership.py
The snapshot includes a private groups CSV. Never add runtime files to Git.
"""
import hashlib
import http.client
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess
import tempfile


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "runtime" / "leadership-validation" / "quotes.json"
BENCHMARK = "sh510300"


def fetch(path):
    conn = http.client.HTTPConnection("127.0.0.1", 8901, timeout=15)
    try:
        conn.request("GET", "/local/" + path, headers={"X-WebTrade": "daily"})
        response = conn.getresponse()
        if response.status != 200:
            raise RuntimeError(f"{path}: HTTP {response.status}")
        return json.load(response)
    finally:
        conn.close()


def daily(symbol):
    code = symbol[2:]
    result = fetch("daily/" + code)
    if result["code"] != code or not result["rows"]:
        raise ValueError(f"{symbol}: unexpected response")
    days = [date for date, _ in result["rows"]]
    if days != sorted(set(days)):
        raise ValueError(f"{symbol}: duplicate or unordered dates")
    return symbol, result["rows"]


def coverage(rows):
    stocks = [code for code in rows if code != BENCHMARK]
    dates = sorted({day for code in stocks for day, _ in rows[code]})[-260:]
    calendar = set(dates)
    bars = [bar for code in stocks for day, bar in rows[code] if day in calendar]
    valid = [bar for bar in bars if bar.get("status") == "ok"]
    print(f"{dates[0]} ... {dates[-1]} ({len(dates)} data days)")
    print(f"Benchmark: {len(calendar.intersection(dict(rows[BENCHMARK])))}/{len(dates)}")
    print(f"Stocks: {len(bars)} rows, {len(stocks)*len(dates)-len(bars)} absent, "
          f"{len(valid)} valid, {sum(b.get('is_st') is False for b in valid)} explicitly non-ST")


def main():
    if OUTPUT.exists():
        raise FileExistsError("Preserve existing replay evidence. Archive leadership-validation before recapture.")
    groups = fetch("groups")["csv"]
    # Exactly the same board filters and static memberships as the live UI.
    script = """
    const csv = require("node:fs").readFileSync(0, "utf8");
    const {groups} = require("./workspace/market.js").parseGroups([["groups.csv", csv]]);
    const stocks = [...new Set([...groups.values()].flatMap(s => [...s]))].sort();
    console.log(JSON.stringify({count: groups.size, stocks}));
    """
    universe = json.loads(subprocess.check_output(
        ["node", "-e", script], input=groups.encode(), cwd=ROOT))
    stocks = universe["stocks"]
    print(f"{universe['count']} groups / {len(stocks)} stocks", flush=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        rows = dict(pool.map(daily, [*stocks, BENCHMARK]))
    coverage(rows)
    data = json.dumps({"groups": groups, "rows": rows}, ensure_ascii=False,
                      allow_nan=False, separators=(",", ":")).encode()
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=OUTPUT.parent, delete=False) as tmp:
        tmp.write(data)
    Path(tmp.name).replace(OUTPUT)
    print(f"{OUTPUT} {len(data)} bytes sha256={hashlib.sha256(data).hexdigest()}")


if __name__ == "__main__":
    main()
