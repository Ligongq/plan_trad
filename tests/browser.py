"""Offline UI smoke test. Synthetic .day files are generated only inside a temp directory."""
import datetime as dt
import os
import random
import struct
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

entry = Path(__file__).resolve().parents[1] / 'workspace' / 'index.html'
rng = random.Random(15)
days = [dt.date(2025, 2, 10) + dt.timedelta(i) for i in range(100)]
days = [x for x in days if x.weekday() < 5]


def build(folder):
    folder.mkdir()
    groups = ['group,symbol,name']
    for i in range(101):
        code = ('sh60' if i % 2 else 'sz00') + f'{i:04d}' if i else 'sh000300'
        if i:
            for j in range(10):
                if 7*j < i <= 7*j+9+j%4:
                    groups.append(f'测试题材{j:02},{code},样本{i:02}')
        close = rng.randint(1200, 8000)
        with (folder / (code + '.day')).open('wb') as f:
            for d in days:
                o = close + rng.randint(-12, 12)
                close = int(o * rng.uniform(0.97, 1.035))
                volume = rng.randint(10000000, 100000000)
                f.write(struct.pack('<5If2I', int(d.strftime('%Y%m%d')), o,
                                    max(o, close)+15, min(o, close)-20, close,
                                    close*volume/100, volume, 0))
    csv = folder.parent / 'groups.csv'
    csv.write_text('\n'.join(groups), encoding='utf8')
    return csv


with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
    root = Path(temp)
    folder = root / 'vipdoc'
    csv = build(folder)
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    page = browser.new_page(viewport={'width': 1440, 'height': 900})
    errors, remote = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda req: remote.append(req.url) if not req.url.startswith('file:') else None)
    page.goto(entry.as_uri())
    assert page.is_visible('#empty') and not page.is_visible('#board')
    page.click('#scan')
    project = root / 'final' / 'old' / 'tools'
    project.mkdir(parents=True)
    (project/'start_app.ps1').write_text('never run')
    page.set_input_files('#root', root / 'final')
    assert 'final/old' in page.inner_text('#report')
    page.click('#dismiss')
    page.click('#start')
    page.click('#load')
    assert 'sh000300' in page.inner_text('#message')
    page.set_input_files('#folder', folder)
    page.set_input_files('#groups', csv)
    page.click('#load')
    page.wait_for_selector('#board', timeout=5000)
    assert page.input_value('#date') == str(days[-1])
    assert page.locator('#ranks button').count() == 10
    assert page.locator('#members button').count() >= 9
    if os.getenv('SCREEN'):
        page.screenshot(path=os.environ['SCREEN'])
    page.click('#prev')
    assert str(days[-1]) not in page.inner_text('body')
    assert page.input_value('#date') == str(days[-2])
    page.select_option('#zoom','20')
    page.locator('#members button').nth(1).click()
    stock = page.inner_text('#stock')
    page.keyboard.press('ArrowDown')
    assert page.inner_text('#stock') != stock
    page.locator('#ranks button').nth(1).click()
    assert page.input_value('#date') == str(days[-2]) and page.input_value('#zoom') == '20'
    page.hover('#chart', position={'x': 25, 'y': 15})
    assert str(days[-21]) in page.inner_text('#ohlc')
    page.click('#next')
    assert page.input_value('#date') == str(days[-1])
    page.select_option('#sort','rs10')
    page.select_option('#volume','volume')
    for width in (1280, 390):
        page.set_viewport_size({'width':width,'height':840})
        assert page.evaluate('document.body.scrollWidth <= innerWidth')
    assert not errors and not remote, (errors, remote)
    browser.close()
    print('PASS · local import / discovery / replay / keyboard / zoom / responsive / no network')
