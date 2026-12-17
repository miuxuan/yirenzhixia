# 异人志 · 《异人之下》本地游戏资料库

面向中文读者的非官方资料索引，围绕腾讯魔方《异人之下》整理游戏机制、人物、门派和原作背景。含剧情剧透。网页仅监听本机，Markdown 是可维护的数据源，SQLite 索引可以随时重建。

**当前收录 172 篇知识条目（含 36 条官网事件和 33 个视频片段）、67 条来源记录。** 人物收录不代表已在游戏中实装。现有攻略主要对应终局测试，缺少客户端实测的部分已标注，不能直接当作正式服结论。

[游戏速览](knowledge/00-基础资料/游戏速览.md) · [核验记录](docs/核验说明.md) · [检索设计](docs/检索与维护.md) · [来源目录](sources/)

[CLI 使用手册](docs/CLI使用手册.md) · [Windows 一键启动](启动资料库.cmd)

## 快速开始

推荐 Node.js 24 LTS，需支持 node:sqlite 和 FTS5。已提交编译好的样式。只使用全文搜索时无需安装 npm 依赖或下载模型。

~~~sh
git clone https://github.com/miuxuan/yirenzhixia.git
cd yirenzhixia
node scripts/library.mjs test
node scripts/library.mjs serve
~~~

打开 [本地资料库](http://127.0.0.1:17826)。保持终端运行，按 Ctrl+C 停止。Windows 可双击「启动资料库.cmd」。如果端口被占用，请先关闭旧服务。Node 提示 SQLite 实验性功能时，可看后续是否打印服务地址。

## 浏览与检索

- 首页的搜索框支持单字、关键词和短问题。点击「说明」查看例子。空格表示多个词都要出现，如「冯宝宝 防反」。
- 人物图鉴按阵营筛选。无本地头像时显示姓氏占位。详情页提供出处和关联条目。
- 世界观百科包括术语、能力、门派与地点。关系图谱按文档引用连线，不推断敌友。剧情时间线分为官网年表、视频年表和编辑篇章概览。按年份、人物、关联词条或原标篇章筛选，跨年区间含首尾。
- 攻略中心按人物、玩法和版本筛选。上海时间到达 review 日期时标注待复核，未过期不等于已实测。
- 资料来源提供参考链接。社区整理、分析推测与官方信息须分别核查，搜索相关性不等于证据等级。

|命令|用途|
|---|---|
|node scripts/library.mjs build|重建索引，检查重名、缺字段和坏引用|
|node scripts/library.mjs test|内存数据库回归测试，不依赖模型|
|node scripts/library.mjs find 王也 诸葛青|按关键词查 Markdown 路径|
|node scripts/library.mjs ask "王也和诸葛青有哪些共同剧情"|按自然语言查询|
|node scripts/library.mjs vector "失去记忆寻找过去的人"|模型就绪时查看相似候选|
|node scripts/library.mjs check|联网检查参考链接，超时需人工复核|

使用「招式速查」按角色、形态或招式名查询。可试「王道长入世技能」「只看官方预下载」「排除王也 诸葛青」「无剧透 新手」。无剧透筛选采用类别白名单，仅约束本次结果，不约束后续关联跳转。在资料来源中可查 27 个腾讯官网教学入口，均仅核对目录。招式目录来自独立玩家站，不能用于推断正式服可用角色。

运行 node scripts/library.mjs bench 检查 30 个固定问题的前三命中。此集用于开发回归，覆盖旧问题及新增内容，不能代表开放问题的准确率。

只读接口 GET /api 返回索引文档，GET /api?ask=1&q=问题 启用自然语言模式。查询参数按 UTF-8 URL 编码，最多 128 个字符。响应头 X-Semantic 为 ready 或 off。不要将本地服务直接暴露到公网。

## 目录结构

~~~text
yirenzhixia/
├── knowledge/                      # 正文，目录编号保留历史顺序
│   ├── 00-基础资料/                 # 产品、平台与玩法概览
│   ├── 01-世界观/                   # 16 个概念与背景
│   ├── 02-人物档案/                 # 20 位人物的身份、经历、游戏记录
│   ├── 03-门派势力/                 # 11 个组织
│   ├── 04-能力体系/                 # 12 项术法与能力
│   ├── 05-剧情时间线/               # 6 个篇章与叙事顺序
│   ├── 06-游戏攻略/                 # 6 篇测试期攻略
│   ├── 07-版本与活动/               # 6 篇开服、安装、账号与测试资料
│   ├── 09-场景与地点/               # 龙虎山、地铁站
│   ├── 10-文化与典故/               # 作品设定与现实文化的边界
│   ├── 11-角色招式/                 # 21 个形态，136 条招式记录（含同名）
│   └── 12-视频年表/                  # 社区解说时间码与官网对照
├── data/异人档案时间线原数据.json      # 官网事件快照，保留原字段与顺序
├── sources/                        # 来源卡片、URL、核对日期
├── assets/portraits/index.json      # 头像出处映射，不含原图
├── docs/                           # 核验记录、检索与维护说明
├── scripts/
│   ├── library.mjs                 # 读取、校验、全文索引、HTTP 与测试
│   ├── timeline.mjs                # 加载年表、映射标题与人物关联
│   ├── queries.json                # 固定查询与目标标题
│   └── semantic.mjs                # 本地分词、ONNX 推理、向量缓存
├── web/
│   ├── index.html                  # 页面、搜索、图谱与弹窗
│   ├── input.css                   # Tailwind 4 样式源文件
│   └── tailwind.css                # 预编译样式，支持免构建启动
├── database/                       # 仅跟踪 .gitignore
│   ├── library.sqlite              # 自动生成全文与关联索引
│   └── semantic.sqlite             # 可选向量缓存
├── onnx/                           # 可选本地模型，不提交
├── package.json / package-lock.json # 脚本与依赖锁定
├── 启动资料库.cmd / 重建索引.cmd     # Windows 入口
├── .gitattributes / .gitignore      # 换行约定和提交边界
└── README.md
~~~

## 新增与校验资料

在 knowledge 对应目录新建 UTF-8 Markdown，复制同类文件的头部。使用受限 YAML 格式，每行一个键，值须为合法 JSON，例如双引号字符串、数字或数组。正文支持标题、段落和管道表格。

~~~markdown
---
title: "平招练习记录"
type: "游戏攻略"
kind: "社区观点"
tags: ["新手","PVP"]
links: ["冯宝宝","终局测试"]
sources: ["防反","招式"]
version: "终局测试"
platform: "PC"
published: "2026-12-14"
checked: "2026-12-14"
review: "2026-12-17"
---
# 平招练习记录

## 适用条件
在此记录条件、依据、操作反馈与未核实项。
~~~

1. title 全库唯一。links 和 sources 使用目标标题，不写路径。新出处在 sources 中新增 type 为「来源」的卡片，填写 kind、url 和 checked。
2. 人物补 group 和 game，剧情补数字 order。区分原作背景、游戏实装和编辑解读。不确定时标待核。更新攻略时保留旧版，调整复核日期。
3. 运行 build 和 test。检查提示、点开来源、核对引用。新增词条或更换模型后重启服务。
4. 提交前用 git diff --cached --stat 检查清单。优先补一手来源、人物实装状态和版本依据。

## 可选组件

### 《异人之下》小程序与官网只读 SDK

独立模块位于 [sdk/yrzx](sdk/yrzx/)，不随资料库启动。接口字段、调用示例和复验记录见[小程序接口文档](docs/异人之下小程序接口文档.md)。使用 Node.js 22 或更高版本，在项目根目录运行以下命令。

```powershell
# 离线测试
node --test sdk/yrzx/index.test.mjs
# 联网抽测公开接口并检查年表兼容性
node sdk/yrzx/verify.mjs
```

联网调用日志追加到本机 `sdk/yrzx/logs/calls.jsonl`，不提交 Git。退出码为 1 时查看控制台和日志，区分请求失败、版本列表为空和年表键冲突。验证命令不会导入数据。

游戏正式上线前保持独立。上线后核对官方公告和适用版本，重新验证接口、处理冲突并保留日志，再单独执行入库流程。

### 视频阅读与 Cookie

双击 [看视频.cmd](看视频.cmd)，粘贴抖音或 B 站 HTTPS 视频链接，也可输入本地媒体文件的完整路径。生成后会在浏览器中打开离线播放器。首次配置、分镜与字幕操作见 [视频阅读说明](docs/视频阅读.md)。

### 本地搜索精排

安装 npm 依赖后，把 [Xenova/bge-reranker-base](https://huggingface.co/Xenova/bge-reranker-base/tree/main) 的 tokenizer.json、tokenizer_config.json、onnx/model_quantized.onnx 放到同一个 models/bge-reranker-base/ 目录。它与 onnx/ 下的向量模型用途不同。语义检索有多个候选且原文没有直接命中时，按需加载模型，在前五项中结合精排和原始得分排序。首次搜索需要加载时间，进程退出后释放内存。可设置环境变量 YIREN_RERANK=0 关闭。结果标有「精排」才表示实际经过模型。

### 本地视频与音频转写

将 [Turbo CTranslate2 模型](https://huggingface.co/mobiuslabsgmbh/faster-whisper-large-v3-turbo/tree/main) 的 model.bin、config.json、tokenizer.json、preprocessor_config.json 和 vocabulary.json 放在 models/faster-whisper-large-v3-turbo/。用 Python 3.12 在独立环境中运行 python -m pip install -r scripts/requirements-media.txt。已配置的 Windows 环境可直接使用下面的命令。

~~~powershell
& .\.local-tools\whisper\Scripts\python.exe scripts/transcribe.py "D:\视频\教学.mp4" --device cpu
~~~

支持本地媒体文件，默认中文并带游戏术语提示。自动模式会探测 GPU 库，CPU 使用 INT8 和四线程。可用 --prompt "冯宝宝、张楚岚、炁体源流" 提供术语。输出在 database/transcripts/，包括带时间码的 SRT 与分段 JSON。同名文件不会覆盖，重跑时可用 --out 指定新目录。核对游戏专名、时间码和版本后再整理进知识库。转写进程结束即释放模型，网页不加载 Whisper。

**本地语义搜索**　安装依赖 npm ci。进入 [Xenova/bge-small-zh-v1.5](https://huggingface.co/Xenova/bge-small-zh-v1.5/tree/main)，将仓库 onnx 子目录里的 model_quantized.onnx 和根目录的 tokenizer.json、tokenizer_config.json 放在本项目同一个 onnx 目录中。运行 build，确认输出 BGE 本地索引，再启动服务。首次计算后按内容哈希复用。缺少模型或运行库时自动回退到全文和规则检索。

**头像**　仅在拥有使用权限时，将对应图片保存为 assets/portraits/人物名.png，并核对 index.json 中的来源。网页默认不从外部加载头像。

**前端开发**　执行 npm ci，修改 web/input.css 或页面类名后运行 npm run css，连同生成的 tailwind.css 一起提交。

## 哪些文件不提交

|范围|原因|
|---|---|
|node_modules、数据库及日志|依赖可重装，索引可重建，缓存可能含本机内容|
|onnx、models|权重体积较大，按需获取并遵循模型许可|
|头像原图、音视频、素材工作文件|第三方素材不随仓库再分发，仅保留图片来源映射|
|creation、方案、templates、knowledge/08-名场面与梗、AGENTS.md|内部工作材料与个人指令，不属于公开资料库|
|旧资料底稿、空占位文件、编辑器配置、环境变量和密钥|避免混入未核实资料、本机路径与敏感信息|

本项目与游戏官方无隶属关系。作品名称、角色和外部图片等权利归各自权利人。来源链接仅供核验，不代表获得转载许可。

年表来自用户提供的官网 JSON，按原数组次序导入，年份与 iSort 组成事件键。原文保留在 JSON，短标题在 scripts/timeline.mjs 中维护。替换文件后运行 build、test 并重启服务。
