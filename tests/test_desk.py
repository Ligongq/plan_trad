import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
import datetime as dt
from fastapi.testclient import TestClient

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'integration'))
import desk
import radar_feeds as f
import radar_cache as c


class DeskTests(unittest.TestCase):
    day = '2026-12-25'

    def test_screen_atomic_and_versioned(self):
        with TemporaryDirectory() as d, patch.object(c,'CACHE',Path(d)), \
             patch.object(c.screen,'quotes',return_value={'a':[1]}) as q, \
             patch.object(c.screen,'_cached') as fake:
            fake.__wrapped__ = lambda day,_:dict(rows=[1],count=1,date=day)
            self.assertTrue(c.snapshot(self.day,'peek')['empty'])
            self.assertFalse(c.snapshot(self.day)['reused'])
            self.assertTrue(c.snapshot(self.day)['reused'])
            self.assertTrue(c.snapshot('2026-12-24','peek')['empty'])
            with patch.object(c,'VERSION','x'):
                self.assertTrue(c.snapshot(self.day,'peek')['empty'])
            with patch.object(c.os,'replace',side_effect=OSError):
                with self.assertRaises(OSError):
                    c.snapshot(self.day,'force')
            self.assertTrue(c.snapshot(self.day)['reused'])
            q.return_value={'a':[2]}
            self.assertTrue(c.snapshot(self.day,'peek')['empty'])

    def test_daily_cutoff(self):
        with TemporaryDirectory() as d,patch.object(f,'ROOT',Path(d)),patch.object(f,'now') as now:
            now.return_value=dt.datetime(2026,12,25,21,56,tzinfo=f.TZ)
            old=f.hot('em',self.day,lambda *_:[['000001',1]])
            now.return_value=now.return_value.replace(hour=22)
            self.assertEqual(f.hot('em',self.day,lambda *_:self.fail())['ts'],old['ts'])
            with self.assertRaises(ValueError):
                f.hot('em','2026-12-24',lambda *_:self.fail())
            with self.assertRaises(ValueError):
                f.hot('tdx',self.day)
            file=Path(d)/('tdx-'+self.day+'.csv')
            file.write_text('day,source,at,code,rank\n2026-12-25,tdx,2026-12-25 21:58,000001,1\n')
            self.assertEqual(f.hot('tdx',self.day)['data'],[['000001',1]])

    def test_ladder_unknown_not_negative(self):
        days=[f'2026-12-{i}' for i in range(21,26)]
        row=dict(name='样本',code='000001',close='10',amount=30000,streak=2,first=None,last=None,breaks=None)
        def evidence(day):
            if day==days[1]:
                raise ValueError('无榜')
            return [dict(row,amount=0 if day==days[2] else row['amount'])],'now','em',1,20261225
        with patch.object(f,'_evidence',evidence),patch.object(f.screen,'quotes'), \
             patch.object(f.screen,'eligible',return_value={'000001':dict(c=10,name='样本',amount=30000)}):
            result=f.ladder(days)
        self.assertEqual(result['days'][2]['conflicts'],1)
        self.assertEqual(result['rows'][0]['pattern'],[True,None,None,True,True])
        self.assertEqual(result['rows'][0]['hits'],3)
        self.assertEqual(result['rows'][0]['streak'],2)

    def test_local_bridge(self):
        app=TestClient(desk.create(8910),base_url="http://127.0.0.1:8910")
        self.assertEqual(app.get('/local/scan?day='+self.day).status_code,403)
        self.assertIn('studyPanel',app.get('/web-trade').text)
        self.assertIn('deskTrial',app.get('/desk.js').text)
        self.assertEqual(app.get('/local/scan',headers={'X-WebTrade':'daily','sec-fetch-site':'cross-site'}).status_code,403)


    def test_reverse_repair_preserves_unknown_and_avoids_double_counting(self):
        sessions = ['2026-12-21','2026-12-22']
        def item(code,close='11'):
            return dict(name='样本',code=code,close=close,amount=20000,streak=1,first=None,last=None,breaks=None)
        def evidence(day,reverse=False):
            if day==sessions[0]:
                return [item('000002')],'now','em',1,20261225
            rows = [item('000001'),item('000002')] if reverse else [item('000001','12'),item('000002')]
            return rows,'now','em',2,20261225
        bars={code:dict(c=11,h=11,name='样本',amount=20000) for code in ['000001','000002']}
        with patch.object(f,'_evidence',evidence),patch.object(f.screen,'quotes'), \
             patch.object(f.screen,'eligible',return_value=bars):
            out=f.ladder(sessions,repair=True)
        self.assertEqual(out['days'][1]['recovered'],1)
        self.assertEqual(out['days'][1]['count'],2)
        rec=next(row for row in out['rows'] if row['code']=='000001')
        self.assertEqual(rec['pattern'],[None,True])
        self.assertEqual(rec['cells'][0]['kind'],'unverified')
        self.assertEqual(rec['hits'],1)

    def test_desk_bundle_syntax(self):
        import subprocess, shutil
        if not shutil.which('node'):
            self.skipTest('Node unavailable')
        subprocess.run(['node','--check'],input=desk.bundle(),encoding='utf8',check=True)
