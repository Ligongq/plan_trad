# Windows 完整应用与行情回放

本分支基于作者主线提交 `47e1b89f3c5428e65f332a5e3d38603f652bc783`（包版本 0.1.21）。作者的 React 页面和完整 FastAPI 由同一进程服务，新增「行情回放」通过同源 `/local/` 接口读取本机 StockDB。运行目录、私有分组和用户数据保存在本地。

## 首次构建

需要 Git、Python 3.12、uv 和 Node 22.22 以上。以下命令在仓库根目录的 PowerShell 执行，`runtime/app` 应为新目录。

```powershell
git submodule update --init
git clone --no-hardlinks upstream/Vibe-Trading runtime/app
git -C runtime/app checkout --detach 47e1b89f3c5428e65f332a5e3d38603f652bc783
python integration/apply.py runtime/app
uv venv runtime/.venv --python 3.12
uv pip install --python runtime/.venv/Scripts/python.exe --require-hashes -r runtime/app/requirements-lock.txt
Push-Location runtime/app/frontend
npm ci
npm run build
Pop-Location
node integration/radar/build.mjs
```

## 本机试用

顶部「沪深选股」与「重点关注」使用独立的沪深 A 股日线。主线和分支、RPS 四线与五个参考公式的操作、实测范围及与 AIStock4A 的对照见[主线观察与参考选股](../docs/stock-screening.md)。

启动已部署的 StockDB，使 `127.0.0.1:7899` 提供日线。运行 `integration\Start-Full-WebTrade.cmd`，访问 [观澜复盘](http://127.0.0.1:8901/radar/)。原[行情回放](http://127.0.0.1:8901/web-trade)仍可使用。可在页面选择分组文件，也可用 `integration\Start-Full-WebTrade.cmd --groups "D:\我的文件\groups.csv"` 本地预载。分组文件采用 UTF-8，每只证券最多展示最近 260 条未复权日线。需要模型或联网服务的作者功能可在相应页面单独配置。试用环境将用户状态放在 `runtime/app-home`，启动时停用定时执行、后台唤醒和模拟结算。

完整启动后，直接打开 [首页](http://127.0.0.1:8901/) 进入[观澜复盘](../docs/radar.md)。下文为仍保留的旧版 `/web-trade` 操作。左侧选择题材，右侧点击成分股。中间可切换个股、题材和竞争对比，支持最多三个题材与基准同时观察。下方矩阵显示截至观察日的最近八个数据日，点击单元格同步切换题材与日期。StockDB 使用静态分组去重后的成交额作为占比分母，基准为 510300 ETF。

在同一标签页通过应用侧栏切换页面，工作台保留当前日线、筛选、进行中的请求、图表位置和日期。后台页面不响应工作台快捷键。外部分组文件更改后刷新浏览器重新读取。点击「刷新 StockDB」可主动更新，刷新浏览器会清空内存快照。

在「浏览功能 → [回测报告](http://127.0.0.1:8901/reports)」使用作者原版报告和研究实验室。页面上方也可打开本机的 V1-A 任务和首板案例。两个本机入口由原工程「启动完整应用.cmd」启动的 8899 服务提供，任务和历史结果归该服务管理。旧书签 /legacy-backtests 会自动跳转到回测报告。

作者源码固定在 upstream/Vibe-Trading。自主计算与图表在 workspace，接入代码在 integration。apply.py 只向独立运行副本写入入口、语言资源和 pages/webtrade 页面。工作台样式限定在 Shadow DOM 内。升级时在新副本重新应用接入代码，并复验导航、报告和真实回放。

Alpha 3 的轻量预览启动方式见 [StockDB.md](StockDB.md)。
