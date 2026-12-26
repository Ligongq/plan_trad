# Web-Trade 本机 StockDB 版 · alpha.3

将整个压缩包解压到一个新目录，保留所有子文件夹。需要 Windows 与 Python 3.10+。使用系统 Python 标准库，不需要安装 Node 或第三方 Python 包。

1. 双击 Start-WebTrade.cmd，保留窗口。已运行的本机 StockDB 直接复用。若 127.0.0.1:7899 未监听，启动器会在 stockdb-path.txt 指定的 0.9.9 目录中查找带 data 目录的 stockdb.exe。仅在找到唯一候选时显示路径。核对是自己下载的可信程序后，输入 Y 并回车即可启动。也可自行启动后点击“重试 StockDB”。
2. 浏览器自动打开本机随机端口的 /web-trade。默认载入同目录 groups.csv。左侧切换题材，右侧切换证券。核对顶栏是否显示 StockDB、成功数以及当前日期，对照源数据检查开高低收、量额。前一交易日和后一交易日可检查时间联动。失败或刷新中断时保留旧数据，关注提示。
3. 页面不更新数据库。若日线太旧，请按原数据工具流程更新后再点击“刷新 StockDB”。端口可用但无数据时，先检查数据库是否已同步、是否启用密码、接口格式和版本。不要分享 token、私有分组或数据库。关闭启动窗口只停止 Web-Trade，StockDB 单独管理。

本机服务仅监听回环地址。通过 [作者的 HTTP 示例](https://github.com/hello245m/free-stockdb/blob/main/调用方式/http/http_api.py) 所用 cmd=get 和日k表按六位代码查询。先用日期通配符，空结果尝试当年和上一年。读取未要求复权的原始返回值，量按股、额按元解释，需在原机核对。按每只证券最多 260 条日线取日期并集，保留最近 260 个日期；缺行不补零。510300 为沪深300 ETF，和指数收益有差异，不可用时超额指标留空。成交占比仅为载入分组样本内占比。当前成分回看未验证历史 ST 信息。此包仅运行行情工作区和只读适配器，其他原版 API（会话、回测等）未启动，可能提示 404。不会恢复或覆盖旧版回测任务。

从源码打包时，按 integration/README.md 生成作者前端并编译，复制 frontend/dist 以及作者 LICENSE、NOTICE、integration 下的 preview.py、stockdb_local.py、Start-WebTrade.cmd 到新目录，保留 frontend/dist 两级目录。可在本机放入私有 groups.csv 与 stockdb-path.txt。
