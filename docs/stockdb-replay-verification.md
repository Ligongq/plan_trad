# StockDB 盘面回放验收

本机 StockDB 提供 2026-12-23、24、25 三个交易日。用 `vals + json=1` 从 7899 独立读取短窗口，逐项与 8901 页面接口的 260 条日线切片对照。核对范围为机器人与电网主设备的全部有效成员，另对载入的证券并集独立求成交额分母。真实分组与逐股响应留在本地运行目录。

| 验收点 | 结果 |
| --- | --- |
| 行情与覆盖 | 两题材三天均完整返回已载入组内符合代码范围的成员。逐股开高低收、成交量、成交额与 StockDB 原始响应一致。 |
| 左栏 | 将排序切为成交占比后，两个题材的排序、占比与成员有效数随日期重算。和去重样本分母重算一致，页面按两位小数显示。 |
| 中栏 | 在三天逐日切换两组代表股票。回放截止日、行情栏、K 线和量额副图同步，切组保留截止日期和缩放。成交量与成交额控件可切换。 |
| 右栏 | 成分股收盘、涨跌幅、当日排序和覆盖日期同步刷新。组成员由当前导入的静态名单定义。 |
| 历史日期刷新 | 回归测试验证刷新可保留有效的日期、题材和个股。 |
| 原回测 | 由新版「旧版回测与首板」点击进入现有 8899 服务，历史 V1-A 任务显示 3344 / 3344 批完成。 |

复验脚本在仓库根目录执行。它只访问本机，在被 Git 忽略的 `runtime` 下写入证据。

```powershell
python -B -X utf8 tests/verify_stockdb_replay.py --output runtime/stockdb-replay-evidence.json
node --test tests/market.test.js tests/ui.test.js
```

## 开源项目借鉴顺序

| 项目 | 拿来解决什么问题 | 什么时候用 |
| --- | --- | --- |
| [OpenCharts](https://github.com/dylanpersonguy/OpenCharts) | 借鉴一个回放游标驱动逐步显示和跨面板联动。 | 继续沿用当前日线组件，先把按日推进、跳转、截止日锁定做扎实。 |
| [KLineChart](https://github.com/klinecharts/KLineChart) / [Lightweight Charts](https://github.com/tradingview/lightweight-charts) | KLineChart 优先试自定义信号、画线和多副图。Lightweight Charts 用作渲染和联动对照。 | 做题材轮次和信号标注时，用相同的本地数据对比十字光标、缩放和截止时点。 |
| [zhifujing](https://github.com/767313977/zhifujing) / [strong-stock-screener](https://github.com/icekale/strong-stock-screener) | 借鉴轮动矩阵、观察池、题材切换与盘后摘要的组织方式。 | 先加好样本覆盖和指标口径，再实现跨日题材排序对照。 |
| [A 股每日复盘看板](https://github.com/Neoooo0909/a-share-daily-review-dashboard) | `v4_ledger.py` 的事前记录、定期验证和回顾与我们的复盘任务最接近。 | 下一阶段设计判断账本时具体参考，保留来源、原版本、截止时间及独立的复核记录。 |
| [AI-Trader](https://github.com/HKUDS/AI-Trader) / [Qlib](https://github.com/microsoft/qlib) / [tdx2db](https://github.com/jing2uo/tdx2db) | 分别参考决策留档、实验追溯、通达信备选导入。 | 等相应需求出现再做专项验证，当前真实盘面继续使用 StockDB。 |
