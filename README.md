# DeepFish v2

国际象棋 PGN 复盘工具：**Stockfish 算棋，DeepSeek 讲棋**。  
面向懂规则、能下完一盘、但看不懂引擎数字的业余棋手。

> **这是 DeepFish v1 的重写版（rewrite），不是 v1 的增量修改。**
>
> v1 仓库：<https://github.com/Btpp123/DeepFish>
>
> v2 在一个空工作区内从零重建：重新设计信息架构与设计系统、把单体逻辑拆成单一职责模块、
> 用共享契约替换“前后端字段靠猜”、并补上可勾选、可命令验证的验收标准。
> v1 只作为**功能样本与问题样本**保留，不直接搬代码。

## 当前状态

**阶段 0–8 已完成。**

已落地：

- npm workspaces：`apps/server`、`apps/web`、`packages/contracts`、`packages/chess-core`。
- `packages/chess-core`：PGN 解析（lichess 双评注、单层变着、FEN 头、升变）、棋子时间线、吃子账、评分归一化、回合分组、PGN 变着导出。
- 后端拆分：`routes/health|analyze|evaluate|explain`、`engine/stockfish` 串行队列、终局本地判定、`llm` 客户端、日志白名单。
- 前端主工作台：真实棋盘与棋子动画、翻页、键盘、翻转、吃子栏、着法列表、检查器、导入弹层。
- 整局评估：自动分批扫描、评估曲线、局势条、进度、点击跳转、扫描中断重试。
- 单步分析：评分、最佳着法、3 条候选、假想线、深度/节点/耗时、棋盘箭头。
- 讲棋：按规则复算事实卡（动过的子能去哪、钉住 / 穿刺、将杀原因、兑子与双重攻击）、两到三段提示词、通用知识、DeepSeek 调用、错误分类与重试、前端缓存、最近 5 条要点记忆。
- 支线：棋盘走棋、悔棋、清空、回主线、导出标准 PGN 变着、重新导入、未导出载入拦截；中间改走前确认，走棋后自动快速估算（10 层 / 2 秒），支线吃子账继承主线。
- 显示设置：曲线 / 局势条 / 着法评分 / 箭头 / 支线自动估算 / 整局扫描深度，会话间保持；单局面分析可选 12/16/18/20 思考强度。
- 响应式：桌面三区、平板两区、窄屏单列 + 底部“此刻 / 着法 / 曲线”页签；无横向滚动。
- 可访问性：棋盘 `role="grid"`、格级 `aria-label`、方向键移动焦点、Enter/Space 选中、axe critical 0。
- 测试：`npm test` 82 项通过；Playwright 84 项通过（桌面 / 平板 / 窄屏）；`npm run test:prompt` 通过。
- `npm run typecheck`、`npm run build`、`npm run check:secrets`、`npm run check:copy`、`npm run check:docs` 均通过。

> 讲棋需要 `.env` 中的 `DEEPSEEK_API_KEY`。没配置时界面会明确提示，其余功能照常。

文档：

- [需求分析与重构方案](docs/需求分析与重构方案.md)
- [验收清单](docs/验收清单.md)
- [讲棋质量交接](docs/讲棋质量交接.md)
- [v1/v2 差异与改进总结](docs/v1-v2差异与改进总结.md)

## 产品边界

DeepFish 只做一件事：把一盘 PGN 变成业余棋手看得懂的复盘。

- **Stockfish 负责“是什么”**：评分、最佳着法、候选路线、局面事实。
- **DeepSeek 负责“为什么”**：用大白话解释意图、失误和更好的选择。
- **代码负责确定性**：所有数字、格子关系、前后变化都来自引擎输出或规则复算，模型不自行产生。
- **讲不清就留白**：宁可少说，不能说错。

## 重写要解决的三个问题

1. **界面乱**：v1 是单页两栏，载入、着法、分析、设置全堆在右栏；没有层次、留白、空态与错误态，窄屏体验差。
2. **冗余与耦合**：v1 的 `app.js` 约 2.8k 行，状态、DOM、网络、支线、导出、缓存混在一起；重复工具函数多套；接口字段靠两端各自手写。
3. **没有验收标准**：v1 有大量断言脚本，但没有一份“做完没有”的可勾选清单。

## 规划技术栈

| 层 | 选型 | 约束 |
|---|---|---|
| 后端 | Node.js + Express + TypeScript | 密钥只在本机后端 |
| 前端 | Vite + 原生 TypeScript 组件 | 不引入 React/Vue 等重型 UI 框架 |
| 棋规 | `chess.js`（npm 依赖，Vite 打包） | 不再维护浏览器端副本 |
| 引擎 | Stockfish UCI 子进程 | 复用串行队列、MultiPV、软超时 |
| 契约 | 共享 `packages/contracts` + 运行时校验 | 前后端同一份类型与校验 |
| 测试 | Node 原生测试 + Playwright + axe | 不依赖 CDN、不依赖外网 |

## 安全基线

- `DEEPSEEK_API_KEY` 只放在本机 `.env`，`.env` 被 `.gitignore` 排除。
- 浏览器只请求同源 `/api/*`，不接触密钥，也不直连 DeepSeek。
- 密钥**只出现在后端构造请求头的那一行**。
- `/api/health` 只回答 `llm.configured: boolean`，**不返回长度、打码预览、前后缀或任何派生值**。
- 日志采用白名单字段，禁止打印请求头、密钥、完整上游响应。
- 本仓库不包含 v1 的 `.env`，也不包含任何真实密钥；开发者需要自行新建并填写。

## Stockfish（鳕鱼引擎）

Stockfish 是开源的国际象棋引擎，负责“算棋”：评分、最佳着法、候选路线。
它和 DeepSeek 分工不同 —— Stockfish 算“是什么”，DeepSeek 讲“为什么”；
DeepFish 在本机以子进程方式调用它，不上传棋谱。

仓库里**不包含**引擎二进制（约 98 MB），原因是：

- GitHub 对单文件超过 100 MB 直接拒收，接近上限的文件也会让每次克隆多出近百 MB；
- Gitee 同样有仓库体积限制；
- Stockfish 使用 GPLv3 许可，和本项目的 MIT 许可不同，独立下载更合适。

### Windows 安装

1. 打开 <https://stockfishchess.org/download/>，下载 Windows x86-64 版本（AVX2 或 universal 都可以）。
2. 解压后把 exe 放到仓库根目录的 `stockfish/stockfish-windows-x86-64-universal.exe`
   （`stockfish/` 目录默认不存在，新建即可；该目录已被 `.gitignore` 忽略）。
3. 或者把 exe 放在任意位置，在 `.env` 里写 `STOCKFISH_PATH=D:\tools\stockfish.exe`。

### 验证

启动项目后访问 <http://127.0.0.1:3001/api/health>，看到 `"engine": { "available": true }` 就是装好了；
页面顶栏也会显示引擎状态。

### macOS / Linux

下载对应平台版本，`chmod +x` 后把 `STOCKFISH_PATH` 指向它。

没有引擎也能启动：看棋谱、翻页、讲棋照常；只有“算棋 / 分析 / 评估条”显示为不可用。

## 目录

```text
deepfish-v2/
  apps/
    server/          Express API、Stockfish 驱动、DeepSeek 客户端、讲棋事实与提示词
    web/             Vite + 原生 TS 组件、设计系统、状态管理
  packages/
    contracts/       前后端共享的请求/响应类型与运行时校验
    chess-core/      PGN 解析、时间线、评分归一化、PGN 导出等纯逻辑
  stockfish/         引擎二进制（gitignore）
  docs/              需求、方案、验收清单
  e2e/               Playwright 桌面 / 平板 / 窄屏
  scripts/           密钥、文案、文档检查
  .env.example       配置模板（不含真实密钥）
```

## 一键启动（Windows）

双击根目录的 `start.bat`。它会：

1. 检查 Node.js 和 `node_modules`，缺失时自动安装依赖；
2. 没有 `.env` 时从 `.env.example` 复制一份；
3. 启动 API 与 Vite；
4. 网页就绪后自动打开 `http://127.0.0.1:5173`。

关闭窗口即停止服务。

## 常用命令

| 命令 | 用途 | 状态 |
|---|---|---|
| `npm run dev` | 同时启动 API（3001）与 Vite（5173） | 可用 |
| `npm run build` | 构建前端静态产物 | 可用 |
| `npm run typecheck` | 三个 workspace 的 TypeScript 检查 | 可用 |
| `npm run test` | 契约、领域与 API 测试 | 可用 |
| `npm run test:core` | 仅 PGN / 时间线 / 评分 / 导出测试 | 可用 |
| `npm run test:api` | 仅 API 契约测试（含引擎形状与讲棋） | 可用 |
| `npm run test:prompt` | 讲棋提示词黄金快照与错误分支 | 可用 |
| `npm run test:e2e` | 浏览器端到端（桌面 + 平板 + 窄屏） | 可用 |
| `npm run test:e2e:desktop` | 仅桌面端到端 | 可用 |
| `npm run check:secrets` | 扫描构建产物与日志中是否出现密钥 | 可用 |
| `npm run check:copy` | 检查界面是否出现未解释的引擎术语 | 可用 |
| `npm run check:docs` | 检查 README 声明、文档链接与命令表 | 可用 |

## 与 v1 的关系

| 保留 | 重写 |
|---|---|
| Stockfish UCI 队列与软超时语义 | 信息架构与全部界面 |
| chess.js 规则、PGN 解析经验 | 模块边界与状态管理 |
| 讲棋“事实 / 讲述”分工 | 接口契约与前后端共享类型 |
| 支线与 PGN 变着导出 | 测试组织与验收方式 |
| 密钥不落浏览器的原则 | 密钥状态接口（移除长度与打码预览） |

## 许可

MIT，全文见 [LICENSE](LICENSE)。
