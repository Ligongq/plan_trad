# plan_trad

Web-Trade · A 股行情研究和历史回放。此仓库跟踪自主开发任务与上游参考版本，行情终端尚未实现。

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
