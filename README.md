# plan_trad

**本机行情入口** · [完整应用构建及试用](integration/README.md) · [Alpha 3 预览包](integration/StockDB.md)。

Web-Trade · A 股行情研究和历史回放。此仓库跟踪自主开发任务与上游参考版本，自 v0.1.0-alpha.2 起 在作者 React 应用内提供行情回放。

**主入口** · [构建与启动](integration/README.md) · 专项分析 → 行情回放。旧版私有回测任务仍待恢复。

## 早期独立入口（兼容）

下载并解压仓库，在 Chrome 或 Edge 中双击打开 `workspace/index.html`。选择通达信 vipdoc 和板块文件即可加载。此入口无需初始化子模块。详见 [使用说明、复用清单与验收记录](docs/phase1.md)。真实数据与旧版集成仍待验收。

## 获取源码

```sh
git clone --recurse-submodules git@github.com:Ligongq/plan_trad.git
cd plan_trad
git submodule status
```

已有本仓库的工作副本在合并最新 main 后运行 `git submodule update --init --recursive`。请使用独立目录，保留旧工程及其数据库。

## 开发约定

- [开发任务与验收](TASKS.md) · [上游评估](UPSTREAM.md)
- 自研代码、适配层和测试提交到本仓库。上游保留在 `upstream/Vibe-Trading`，按提交固定，避免直接修改子模块后丢失改动。
- 先读旧版的数据接口与存储，再确定接入方式。升级上游时独立提交版本变动和验证结果。
- 本仓库公开。个人研究与行情文件放在仓库外或本地忽略目录，推送前检查暂存差异。禁止提交账户、持仓、个人分组、行情库和密钥。

## 版本追踪

查看 [变更记录](CHANGELOG.md) 和 [版本标签](https://github.com/Ligongq/plan_trad/tags)。本项目使用独立版本号。v0.0.1 记录规划基线，首个行情工作区目标为 v0.1.0。

每次交付在提交说明中写任务号和变化，更新 TASKS.md 与 CHANGELOG.md，记录测试命令、结果、限制和上游提交号。检查暂存内容后提交。发布时在已验证的 main 上执行以下命令，替换示例版本和摘要。

```sh
git status --short
git tag -a v0.1.0 -m "WT-01..04 行情工作区"
git push --atomic origin main refs/tags/v0.1.0
git ls-remote origin refs/heads/main 'refs/tags/v0.1.0^{}'
```

工作区有未提交修改时先核对。核验远端两行提交号相同。推送失败先检查远端变化，不强推、不移动已发布标签。用 `git diff v0.0.1..v0.1.0` 比较两版。
