from pathlib import Path
import sys
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from fastapi import FastAPI
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'integration'))
import radar_api as r


class RadarTests(unittest.TestCase):
    def test_date_column_not_server_sort(self):
        header = "|代码|个股热度排名[20261227]|个股热度排名[20261225]|\n"
        table = header + '\n'.join(f'|{i:06d}.SZ|{i}|{21-i}|' for i in range(1,21))
        self.assertEqual(r.parse_ifind(table, "2026-12-25")[0], ["000001",20])
        with self.assertRaises(ValueError):
            r.parse_ifind(table, "2026-12-26")

    def test_posts_need_a_time_and_local_article_link(self):
        html = '<section>甲作者 2026-12-20 11:02 标题 <a href="/a/abc">内容</a></section>'
        self.assertEqual(r.parse_posts(html*2),[dict(author='甲作者', date='2026-12-20 11:02',
            title='标题', text='内容',url='https://www.jiuyangongshe.com/a/abc')])
        self.assertEqual(r.parse_posts(html.replace('/a/abc','https://example.org/a/abc')),[])

    def test_api_and_spa_can_coexist(self):
        app=FastAPI()
        with patch.object(r,'DIST',Path(__file__).resolve().parents[1]/'integration/radar'):
            self.assertTrue(r.attach(app,8902))
        self.assertFalse(any(getattr(route,'path',None)=='/' for route in app.routes))
        @app.get('/{route:path}')
        def fallback(route:str):
            return 'spa'
        cli=TestClient(app,base_url='http://127.0.0.1:8902')
        self.assertEqual(cli.get('/',follow_redirects=False).headers['location'],'/radar/')
        self.assertEqual(cli.get('/reports').json(),'spa')
        self.assertEqual(cli.get('/?session=x').json(),'spa')
        self.assertEqual(cli.get('/local/radar/em').status_code,403)
        cli.headers['x-webtrade']='daily'
        self.assertEqual(cli.get('/local/radar/jy?author=invalid%2Furl').status_code,400)
        with patch.object(r,'sessions',return_value=['2026-12-25']):
            self.assertEqual(cli.get('/local/radar/board?day=2026-12-27').status_code,400)

    def test_expired_snapshot_is_explicitly_marked(self):
        old=dict(ts=1,at='2026-12-25 09:30',data=[['000001',1]])
        with patch.dict(r.CACHE,{('em','live'):old}),patch.object(r,'ranks',side_effect=TimeoutError):
            self.assertEqual(r.feed('em',''),dict(**old,stale=True))
