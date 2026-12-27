from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "integration"))
from reference_formulas import evaluate
from screen import calculate, percentiles, overview
from screen_data import snapshot


def bar(i, c=100, st=False):
    return dict(o=c, h=c, l=c, c=c, volume=100, amount=10000, turnover=1,
                name="example", is_st=st, date=f"{i:04}")


class Screens(unittest.TestCase):
    def setUp(self):
        self.bars = [bar(i) for i in range(320)]
        self.ranks = [{50: 98, 120: 98, 250: 98} for _ in self.bars]

    def test_rank_ties_and_eligibility(self):
        self.assertEqual(percentiles([(1,"a"), (1,"b"), (3,"c")]), {"a":25,"b":25,"c":100})
        self.assertEqual(percentiles([(1,"a")]), {})
        rows = {"a": self.bars, "b": [bar(i, i+1) for i in range(320)],
                "c": [bar(319, st=True)], "d": [bar(319, st=None)]}
        out = calculate(rows,"0319")
        self.assertEqual(out["count"],2)
        self.assertEqual(out["rows"][0]["code"],"b")
        self.assertEqual(out["rankCount"],2)
        self.assertEqual(out["rows"][0]["ranks"][250],100)

    def test_rank_history_uses_each_dates_universe(self):
        other = [bar(i, i+1) for i in range(320)]
        other[-2]["is_st"] = True
        result = calculate({"a": self.bars, "b": other}, "0319")
        self.assertEqual(result["chartDays"], [f"{i:04}" for i in range(275,320)])
        best = result["rows"][0]
        self.assertEqual(best["trend"][-3:], [[1000]*4, None, [1000]*4])
        self.assertEqual(result["rows"][1]["trend"][-1], [0]*4)

    def test_daily_strict_threshold_and_minimum(self):
        self.ranks[-1]={120:95.99,250:95.99}
        self.assertFalse(evaluate(self.bars,self.ranks)["daily"])
        self.ranks[-1][120]=96
        self.assertTrue(evaluate(self.bars,self.ranks)["daily"])
        self.assertIsNone(evaluate(self.bars[:253],self.ranks[:253])["daily"])

    def test_exact_five_percent(self):
        bars=[bar(i,8.60) for i in range(320)]
        bars[-1]=bar(319,9.03)
        self.assertTrue(evaluate(bars,self.ranks)["pocket"])
        bars[-1]=bar(319,9.02)
        self.assertFalse(evaluate(bars,self.ranks)["pocket"])

    def test_pocket_and_gap(self):
        self.bars[-1]=bar(319,110)
        self.bars[-1]["l"]=109
        result=evaluate(self.bars,self.ranks)
        self.assertTrue(result["pocket"])
        self.assertIsNone(result["gap"])
        self.bars.append(bar(320,111))
        self.ranks.append({})
        self.assertTrue(evaluate(self.bars,self.ranks)["gap"])
        self.bars[-1]["l"]=100
        self.assertFalse(evaluate(self.bars,self.ranks)["gap"])

    def test_reversal_first_only_and_train_turnover(self):
        self.bars[280]["l"]=95  # Higher 20-bar low than the 50-bar low.
        for i in range(317,320):
            self.bars[i]=bar(i,101+i-317)
        self.assertTrue(evaluate(self.bars[:-1],self.ranks[:-1])["reversal"])
        self.assertFalse(evaluate(self.bars,self.ranks)["reversal"])
        bars=[bar(i,i+100) for i in range(320)]
        bars[-2]["h"]=430
        self.assertTrue(evaluate(bars,self.ranks)["train"])
        bars[-1]["turnover"]=10
        self.assertFalse(evaluate(bars,self.ranks)["train"])
        bars[-1]["turnover"]=None
        self.assertIsNone(evaluate(bars,self.ranks)["train"])

    def test_null_bar_and_future_isolation(self):
        self.bars[270] = dict(date="0270",missing=True,is_st=None)
        out=calculate({"a": self.bars},"0319")
        self.assertEqual(out["isolated"],1)
        self.assertEqual(out["rows"][0]["bars"],49)
        self.assertTrue(all(v is None for v in out["rows"][0]["flags"].values()))
        self.bars.append(bar(320,5000))
        self.assertEqual(out,calculate({"a": self.bars},"0319"))

    def test_no_prior_is_unknown(self):
        with patch("screen.quotes",return_value={"a":[bar(1)]}):
            self.assertEqual(overview("0001")["paired"],0)

    def test_breadth_does_not_double_round(self):
        dates=["0001","0002"]
        def rows(day,bucket):
            return {i:[bar(int(day),101 if i<68 and day==dates[1] else 100)] for i in range(502)}
        with patch("screen.quotes",side_effect=rows):
            result=overview(dates[1],dates[0],dates)
            self.assertEqual(result["trail"][-1],100*result["up"]/result["paired"])
            self.assertEqual(round(result["trail"][-1],1),13.5)

    def test_market_scope(self):
        def rows(prefix,*args):
            codes=["000001","300001","302132","600000","688981","689009","920001"]
            return [[k,20261225,"sample",1,1,1,1,100,100,False,1] for k in codes if k.startswith(prefix)]
        with patch("screen_data._read",side_effect=rows):
            self.assertEqual(set(snapshot("2026-12-25")),{"000001","300001","302132","600000","688981"})

