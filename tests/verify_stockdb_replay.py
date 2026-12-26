"""Read-only live replay check. Keep the output local (it contains group samples)."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import csv
from decimal import Decimal
import io
import json
from pathlib import Path
import re
from urllib.parse import urlencode
from urllib.request import Request, urlopen


MAIN = re.compile(r'(sh60[0135]|sz00[0123])[0-9]{3}\Z')
FIELDS = {'o': 'open', 'h': 'high', 'l': 'low', 'c': 'close', 'volume': 'volume', 'amount': 'amount'}


def get(url, bridge=False):
    request = Request(url, headers={'X-WebTrade': 'daily'} if bridge else {})
    with urlopen(request, timeout=20) as response:
        return json.load(response, parse_float=Decimal)


def valid(bar):
    return bar and bar['volume'] > 0 and bar['amount'] > 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=8901)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    bridge = f'http://127.0.0.1:{args.port}/local/'
    groups = {}
    names = {}
    ignored = {'观察', '养股', '交叉型公司', '市场参照'}
    for row in csv.DictReader(io.StringIO(get(bridge + 'groups', True)['csv'])):
        code = {'USHA': 'sh', 'USZA': 'sz'}.get(row['market'], '') + row['code']
        if MAIN.fullmatch(code) and row['group'] not in ignored:
            groups.setdefault(row['group'], set()).add(code)
            names[code] = row['name']
    subjects = ('机器人', '电网主设备')
    population = set().union(*groups.values())
    dates = [d for d, row in get(bridge + 'daily/510300', True)['rows'] if row['status'] == 'ok'][-4:]
    assert len(dates) == 4

    def fetch(code):
        query = urlencode({'cmd': 'vals', 't': '日k', 'k1': 'key:' + code[-6:],
                           'k2': 'fwd:' + ','.join(d.replace('-', '') for d in (dates[0], dates[-1])), 'json': 1})
        rows = {}
        for row in get('http://127.0.0.1:7899/?' + query):
            assert row['code'] == code[-6:]
            date = str(row['date'])
            key = f'{date[:4]}-{date[4:6]}-{date[6:]}'
            assert key not in rows
            rows[key] = row
        return code, rows

    def bridge_bars(code):
        return code, dict(get(bridge + 'daily/' + code[-6:], True)['rows'])

    with ThreadPoolExecutor(max_workers=4) as pool:
        raw = dict(pool.map(fetch, sorted(population | {'510300'})))
        served = dict(pool.map(bridge_bars, sorted(set().union(*(groups[g] for g in subjects)) | {'510300'})))

    result = {'group_count': len(groups), 'universe': len(population), 'dates': dates[1:], 'checks': []}
    for previous, date in zip(dates, dates[1:]):
        denominator = sum(rows[date]['amount'] for code, rows in raw.items() if code in population and valid(rows.get(date)))
        rows = []
        for group in subjects:
            ranked = []
            amount = 0
            coverage = 0
            for code in sorted(groups[group]):
                bar, prior = raw[code].get(date), raw[code].get(previous)
                ui_bar = served[code].get(date)
                if valid(bar):
                    assert ui_bar and ui_bar['status'] == 'ok', (group, code, date)
                    assert all(ui_bar[field] == bar[source] for field, source in FIELDS.items()), (code, date)
                    amount += bar['amount']
                    coverage += 1
                else:
                    assert not ui_bar or ui_bar['status'] != 'ok', (group, code, date)
                if valid(bar) and valid(prior):
                    change = (Decimal(bar['close']) / Decimal(prior['close']) - 1) * 100
                    ranked.append((change, code))
            ranked.sort(reverse=True)
            leaders = [{'code': code, 'name': names[code], 'pct': change} for change, code in ranked[:3]]
            sample = next(code for code in sorted(groups[group]) if all(valid(raw[code].get(d)) for d in dates))
            rows.append({'theme': group, 'coverage': coverage, 'members': len(groups[group]), 'amount': amount,
                         'share': Decimal(amount) * 100 / Decimal(denominator), 'leaders': leaders,
                         'sample': {'code': sample, 'name': names[sample], **served[sample][date]}})
        result['checks'].append({'date': date, 'denominator': denominator, 'themes': rows})
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2, default=str), encoding='utf-8')
    print(json.dumps(result, ensure_ascii=False, default=str))


if __name__ == '__main__':
    main()
