"""StockDB screen snapshots. Never store a failed scan or mix observation dates."""
import datetime as dt
import gzip
import hashlib
import json
import os
from pathlib import Path
import tempfile
from time import monotonic

import screen

HERE = Path(__file__).resolve().parent
CACHE = HERE.parent / 'runtime/radar-cache'
VERSION = hashlib.sha256(b'v1' + b''.join((HERE / name).read_bytes() for name in
    ('screen.py', 'reference_formulas.py', 'screen_data.py', 'stockdb_local.py'))).hexdigest()[:16]


def snapshot(day, mode='run'):
    if mode not in ('peek', 'run', 'force') or dt.date.fromisoformat(day).isoformat() != day:
        raise ValueError("筛选参数错误")
    path = CACHE / f'{day}-{VERSION}.json.gz'
    with screen.SCAN_LOCK:
        bars = screen.quotes(day, int(monotonic() // 180))
        stamp = hashlib.sha256(json.dumps(bars, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
        if mode != 'force':
            try:
                result = json.loads(gzip.decompress(path.read_bytes()))
                if (result['date'] == day and result['stamp'] == stamp and result['version'] == VERSION
                        and result['count'] == len(result['rows'])):
                    return dict(result, reused=True)
            except (KeyError, OSError, ValueError, EOFError, TypeError):
                pass
            if mode == 'peek':
                return dict(empty=True)
        result = screen._cached.__wrapped__(day, 0)
        if not result['rows'] or result['date'] != day:
            raise ValueError('观察日与计算结果不符')
        result.update(version=VERSION, stamp=stamp,
                      saved=dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).strftime('%Y-%m-%d %H:%M'))
        CACHE.mkdir(exist_ok=True, parents=True)
        with tempfile.NamedTemporaryFile(dir=CACHE, delete=False) as tmp:
            temp = Path(tmp.name)
        try:
            temp.write_bytes(gzip.compress(json.dumps(result, ensure_ascii=False, allow_nan=False,
                                                      separators=(',', ':')).encode(), compresslevel=2))
            os.replace(temp, path)
        finally:
            temp.unlink(missing_ok=True)
        return dict(result, reused=False)

