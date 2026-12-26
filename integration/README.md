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
```

## 本机试用

启动已部署的 StockDB，使 `127.0.0.1:7899` 提供日线。运行 `integration\Start-Full-WebTrade.cmd`，访问 [行情回放](http://127.0.0.1:8901/web-trade)。可在页面选择分组文件，也可用 `integration\Start-Full-WebTrade.cmd --groups "D:\我的文件\groups.csv"` 本地预载。分组文件采用 UTF-8，每只证券最多展示最近 260 条未复权日线。需要模型或联网服务的作者功能可在相应页面单独配置。试用环境将用户状态放在 `runtime/app-home`，启动时停用定时执行、后台唤醒和模拟结算。

新版左侧的[旧版回测与首板](http://127.0.0.1:8901/legacy-backtests)直接通往原应用的 V1-A 回测任务中心与首板价量研究。运行旧工程的「启动完整应用.cmd」可启动 8899。任务、结果与首板数据仍由旧服务维护；旧版 V1-A、行情因子与首板研究的源码迁移需要另行处理其数据版本、缓存和历史结果依赖。

Alpha 3 的轻量预览启动方式见 [StockDB.md](StockDB.md)。
