import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'integration'))
from stockdb_local import normalize, read_daily


class StockDBTests(unittest.TestCase):
    def test_turnover_is_not_synthesized(self):
        row=dict(code="600519",date=20241018,open=50,close=51,high=51,low=50,volume=1,amount=51)
        self.assertNotIn("turnover",normalize([row],"600519")[0][1])
        result=normalize([dict(row,turnover=3.17,is_st=False)],"600519")[0][1]
        self.assertIs(result["is_st"],False)
        self.assertEqual(result["turnover"],3.17)

    def test_requests_json_and_reads_stockdb_key_value_rows(self):
        payload = [['日k:600519:20241018', {
            'date': 20241018, 'code': '600519', 'open': 100, 'high': 102,
            'low': 99, 'close': 101, 'volume': 1000, 'amount': 101000,
        }]]
        with patch('stockdb_local.http.client.HTTPConnection') as factory:
            connection = factory.return_value
            response = connection.getresponse.return_value
            response.status = 200
            response.read.return_value = json.dumps(payload).encode('utf-8')
            raw = read_daily('600519', '2024*')
            method, url = connection.request.call_args.args
            self.assertEqual(method, 'GET')
            self.assertEqual(parse_qs(urlsplit(url).query), {
                'cmd': ['get'], 't': ['日k:600519:2024*'], 'json': ['1'],
            })
            connection.close.assert_called_once()
        self.assertEqual(normalize(raw, '600519')[0], ('2024-10-18', {
            'o': 100, 'h': 102, 'l': 99, 'c': 101, 'volume': 1000,
            'amount': 101000, 'status': 'ok',
        }))


if __name__ == '__main__':
    unittest.main()
