# 异人志 CLI 使用手册

适用于 Windows PowerShell。日常查阅只需双击项目根目录的「启动资料库.cmd」。窗口显示本地地址后，默认浏览器会打开资料库。首次启动的窗口需要保持运行，按 Ctrl+C 停止。重复双击会刷新索引、复用同一服务并打开网页。

## 1. 打开终端

在资源管理器中进入项目目录，右键选择“在终端中打开”。也可以先执行以下命令。下文所有示例均从项目根目录运行。

~~~powershell
Set-Location 'E:\AI\projects\yirenzhixia'
node --version
node scripts/library.mjs test
~~~

推荐 Node.js 24 LTS 或当前已测试的 26。只读全文检索和网页不要求 Python。若系统找不到 node，本机可优先使用双击启动器，它会尝试项目所用的 Codex 运行环境。

## 2. 启动、更新、关闭

|目的|命令|
|---|---|
|一键打开浏览器|.\启动资料库.cmd|
|只启服务，不弹浏览器|node scripts/library.mjs serve|
|重新读取内容，重建索引|node scripts/library.mjs build|
|双击重建并查看提示|.\重建索引.cmd|
|停止服务|在启动窗口按 Ctrl+C，必要时按 Y 确认|

默认地址 http://127.0.0.1:17826/ 。网页只监听本机。关闭标签页不会停止服务。修改脚本、更换模型或修改人物头像映射后，停止旧服务再启动。仅编辑资料时重新双击启动器即可，旧标签页按 F5。

页头“内容更新于”取当前索引中 Markdown 与官网年表 JSON 文件的最新本地修改时间，统一为北京时间。它不表示游戏公告发布日期、资料核实日期、故事年份或服务启动时间。重建索引不会触碰原始资料。复制、重新克隆或恢复文件可能改变本地时间。官网原始日期见事件详情。

端口冲突时，在同一 PowerShell 窗口运行：

~~~powershell
$env:YIREN_PORT = '17827'
.\启动资料库.cmd
~~~

另开终端不会继承这次设置。停止后用 Remove-Item Env:YIREN_PORT 恢复默认端口。

## 3. 在终端查资料

~~~powershell
node scripts/library.mjs find 冯宝宝 防反
node scripts/library.mjs ask "王也和诸葛青有哪些共同剧情"
node scripts/library.mjs ask "只看官方预下载"
node scripts/library.mjs ask "2014年吕良"
node scripts/library.mjs ask "视频年表"
node scripts/library.mjs vector "嘴上嫌麻烦却总替别人收拾残局的人"
~~~

- find 做全文检索，多个词必须同时出现。
- ask 识别别名、年代、来源和排除条件。可以试“无剧透 新手”“排除王也 诸葛青”“官方反击教学”。
- vector 用本地 BGE 获取相似候选。模型缺失时回退，请看终端提示。语义相似度不能证明事实。
- 输出主要是资料类型和相对路径。查看正文可执行 Get-Content -Encoding utf8 -LiteralPath 'knowledge/06-游戏攻略/防反与投技.md'。官网事件共享 JSON 路径，按事件查看建议使用网页或下方接口。

## 4. 新增内容和检查质量

1. 在 knowledge 中复制同类 Markdown 至新文件。新增出处先在 sources 创建来源卡片。字段示例见 README.md。
2. 修改唯一标题、正文、links 和 sources。链接按标题匹配。官网年表读取 data/异人档案时间线原数据.json，视频解说放在 knowledge/12-视频年表，两种纪年分开。
3. 保存为 UTF-8，依次运行以下命令。

~~~powershell
node scripts/library.mjs build
node scripts/library.mjs test
node scripts/library.mjs bench
~~~

build 会报告缺字段、来源缺失、引用错误等。test 在内存中跑回归测试。bench 核对 scripts/queries.json 中目标是否进入前三；它不是全库准确率。需要联网检查公开来源时单独运行 node scripts/library.mjs check。超时要人工复查。

## 5. 本地接口（可选）

先启动服务，在另一个 PowerShell 窗口执行：

~~~powershell
$base = 'http://127.0.0.1:17826'
Invoke-RestMethod "$base/health"
$q = [uri]::EscapeDataString('吕欢死因')
Invoke-RestMethod "$base/api?ask=1&q=$q" | ForEach-Object { $_ } | Select-Object title,kind,timecode,file
~~~

/health 应返回 ready。/api 不带参数可读取全部条目，去掉 ask=1 改为严格全文检索。自定义端口时同步修改 $base。

## 6. 视频工具（可选）

~~~powershell
$python = '.\.local-tools\whisper\Scripts\python.exe'
& $python scripts/video.py --check
.\看视频.cmd
& $python scripts/video.py 'D:\视频\教学.mp4' --start 30 --end 60 --no-asr --open
& $python scripts/transcribe.py 'D:\视频\教学.mp4' --device cpu
~~~

将示例路径换成本地文件。视频阅读输出到 video-library，单独转写输出到 database/transcripts。--check 仅检查 Cookie 文件格式与有效期，不检查登录状态。不要把 Cookie 写进命令或提交到 Git。更多参数见 docs/视频阅读.md。

## 7. 常见问题

- 浏览器没有打开：查看启动窗口中的实际地址，复制到浏览器。若窗口报端口占用，换端口或关闭自己启动的旧版本。
- 页面仍显示旧内容：确认修改的是已收录目录中的文档，重建后刷新。docs 下的说明和本地视频不会计入更新时间。
- 模型未就绪：基础查询仍可用。需要增强搜索时，按 README 准备模型和依赖。首次部署依赖可用 npm ci。修改 Tailwind 源样式后运行 npm run css。
- 资料重名或引用失效：按终端列出的文件检查 title、links 和 sources，修正后重新运行 build 和 test。
