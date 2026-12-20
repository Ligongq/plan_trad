# 上游核查 · 2026-12-20

[HKUDS/Vibe-Trading main 快照](https://github.com/HKUDS/Vibe-Trading/tree/83294caed618e69d77523effaad5a29bfa47b288) · [发布记录 v0.1.21](https://github.com/HKUDS/Vibe-Trading/blob/v0.1.21/CHANGELOG.md) · [发布后差异](https://github.com/HKUDS/Vibe-Trading/compare/v0.1.21...83294caed618e69d77523effaad5a29bfa47b288)

12 月 19 日发布 v0.1.21。子模块固定到 83294caed618e69d77523effaad5a29bfa47b288，比标签多 27 个提交，含修复与路线图更新。旧工程版本未知，以下为上游能力评估。

| 位置（相对上游） | 用途 | 接入判断 |
|---|---|---|
| agent/backtest/engines/china_a.py | T+1、价格限制及交易数量规则 | 复用前核查历史规则、特殊证券与数据口径 |
| guides/research-lab.md | 固定输入，训练、选择及留出期分开，重放交易成本 | 用于验证形态的增量价值 |
| agent/src/projects/ | 研究项目、笔记比较、证据快照 | 借鉴版本留痕，保存原始预判 |
| guides/research.md | Desk、研究项目和任务 | 延后接入，不依赖多角色流程启动看盘 |

验证环境为 Python 3.12，运行 `python -m pytest -q agent/tests/test_china_a_engine.py agent/tests/test_china_a_board_order_grid.py`，关闭第三方 pytest 插件自动加载，58 项通过。未运行完整应用或实盘接口。

升级前备份运行目录，留意旧日内数据的时区变化及 /swarm 到 /api/desk 的迁移。离线核查时设置 VIBE_TRADING_ENABLE_SCHEDULER=0 和 VIBE_TRADING_BACKGROUND_WAKE=0，避免触发后台任务。上游 README 的 2027 H1 工作区、图表上下文等仍属草案。
