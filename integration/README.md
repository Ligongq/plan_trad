# Web-Trade · v0.1.0-alpha.2

本版在作者 React Router 的 Layout 下新增“专项分析 → 行情回放”（/web-trade）。使用隔离的 Shadow DOM 挂载现有图表控制器，切走时解除监听。保留作者的 /reports。没有旧电脑的 /backtest-tasks、/guide、D0 及 V1-A 工作副本，尚未合并这些本地定制。

## 预览包

解压后在 Windows 双击 Preview.cmd，需 Python 3，脚本只在 127.0.0.1 的空闲端口启动编译好的 React 前端，自动打开行情回放。关闭窗口即可停止。预览不启动后端、模型、回测和行情服务，其他依赖 API 的页面可能报离线。选择“载入分组”可浏览题材和个股；“导入日线”支持原通达信格式。未连接行情时指标留空，成员顺序为文件顺序。

## 从仓库构建

在仓库根目录执行，目标使用全新的独立副本。不要对旧工作区执行安装脚本。

```sh
git submodule update --init
git clone --no-hardlinks upstream/Vibe-Trading runtime/app
git -C runtime/app checkout --detach 83294caed618e69d77523effaad5a29bfa47b288
python integration/apply.py runtime/app
cd runtime/app/frontend
npm ci
npm run build
npm run test:run -- src/components/layout/__tests__/Navigation.test.tsx
```

使用 Node 22.22+ 和 Python 3.12。在独立 Python 环境安装作者 agent/requirements.txt 后，可从 runtime/app/agent 运行 `python -m cli serve --host 127.0.0.1 --port 8899`。测试使用空用户目录、VIBE_TRADING_ENABLE_SCHEDULER=0 和 VIBE_TRADING_BACKGROUND_WAKE=0。无模型配置时不验收 AI 功能。

## 数据接口边界

[free-stockdb 0.9.9](https://github.com/hello245m/free-stockdb/tree/f763be478eaa68557e16cfd1d15f49bb73e2c944) 文档列出本机 127.0.0.1:7899 以及 rd.get_data 的 code、start、end、frequency、fq、fields、as_df 参数。尚未调用。旧 D0 记录是离线读取响应，接入前需核对返回结构、交易日期、量额单位、复权依据与 pre_close；不假设旧数据与新版本等价。

## 验证

Linux 隔离副本验证作者前端构建、7 项导航测试和原服务 /web-trade、/reports 浏览器加载。无 Windows 实机验证。真实历史日线和旧任务恢复单独验收。
