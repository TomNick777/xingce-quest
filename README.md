# 行测 Quest (Xingce Quest)

> 一款支持 **Steam 风格大屏幕模式（Big Picture Mode）** 与 **全手柄控制** 的本地公考行测刷题终端。集模块专项训练、历年真题全真模考、SM-2 遗忘曲线错题本、AI 流式解析诊断与游戏化成长体系于一体。

![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22.5-339933?logo=nodedotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?logo=tailwindcss&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-node%3Asqlite-003B57?logo=sqlite&logoColor=white)
![Gamepad](https://img.shields.io/badge/Web_Gamepad_API-Xbox%20%7C%20PS%20%7C%20Switch-107C10)

---

## 核心特性

### 1. Steam 风格大屏幕模式（Big Picture Mode）
- **10-foot 客厅/大屏 UI**：深邃暗蓝渐变基底配合动态环境光晕（随当前焦点模块平滑变色）、白色+电光蓝焦点发光框与居中滚动动效。
- **多品牌手柄自动识别**：通过原生 Web Gamepad API 自动识别 **Xbox**、**PlayStation（DualSense / DualShock）** 与 **Nintendo Switch（Pro / Joy-Con）** 手柄，动态切换对应键帽图标；也可在快捷菜单中手动锁定图标风格。
- **丝滑手柄驱动**：支持十字键与左摇杆**长按连发加速**、左摇杆径向死区与主轴防误触、右摇杆平滑滚屏，以及答对/连击/错题/焦点移动时的双马达震动与 Web Audio 合成音效。
- **五大原生全手柄频道**：
  - **主页**：动态 Hero 横幅 + 横向游戏封面轮播（继续未完成存档、SM-2 今日到期复习、薄弱子题型攻克、六大行测核心模块快速开练）。
  - **题库练习**：`LT`/`RT` 切换模块、`X`/`Y` 切换乱序与仅刷未做新题、4 列子题型 2D 网格空间导航。
  - **历年模考**：`LT`/`RT` 筛选地区与年份，一键启动全真考场计时。
  - **错题复习**：`LT`/`RT` 切换「今日到期 / 全部错题 / 我的收藏」，`X` 一键刷全队列，`A` 单题重练。
  - **战绩成就**：段位与正确率总览、六大模块正确率条形图、22 项成就徽章墙与历史模考复盘入口。
- **Steam 快捷菜单（Quick Access）**：随时按手柄 `Guide` 键、大屏主页 `Start` 键或键盘 `Shift+Tab` 呼出右侧抽屉，支持直调作答模式、手柄图标风格、音效、震动、大屏字号、主题、全屏开关，并内置**实时手柄按键测试面板**。

### 2. 桌面专注模式 & 答题竞技场
- **桌面 / 大屏双形态无缝切换**：标准桌面顶栏一键进入大屏幕模式，刷题结束后可随时退回桌面模式。
- **六大模块专项与全真模考**：覆盖 `政治理论`、`常识判断`、`言语理解与表达`、`数量关系`、`判断推理`、`资料分析` 六大模块；支持资料分析左右分屏拖拽、电子草稿纸、实时答题卡与超时提醒。

### 3. SM-2 智能错题本
- 基于 **SuperMemo-2（SM-2）** 记忆曲线自动计算复习间隔（重来 1 天 / 困难 / 良好 / 已掌握 14 天+）。
- 支持错因标签（审题失误、概念混淆、计算粗心等）、个人笔记、收藏夹与错题导出。

### 4. AI 导师解析与战绩诊断
- 兼容 **DeepSeek**、**OpenAI** 及本地 **Ollama** 等 OpenAI 协议接口，支持 SSE 流式输出单题思路解析与整体薄弱点诊断报告。
- API Key 本地加密脱敏展示，数据完全保存在本地 SQLite 数据库中。

### 5. 游戏化成长体系
- 答题获取 XP、升级考生段位、连击（Combo）加成、90 天练习热力图与 22 项可解锁成就徽章。

---

## 手柄与键盘操作对照

### 大屏幕模式（Big Picture）

| 功能 | Xbox / 通用手柄 | PlayStation | Switch | 键盘替代按键 |
| :--- | :--- | :--- | :--- | :--- |
| 移动焦点 / 网格导航 | 十字键 / 左摇杆 | 十字键 / 左摇杆 | 十字键 / 左摇杆 | `WASD` / 方向键 |
| 确认 / 进入 / 开练 | `A` | `✕` | `B` | `Enter` / `Space` |
| 返回 / 关闭弹窗 | `B` | `○` | `A` | `Esc` / `Backspace` |
| 切换顶层频道 | `LB` / `RB` | `L1` / `R1` | `L` / `R` | `Q` / `E` |
| 切换模块 / 筛选队列 | `LT` / `RT` | `L2` / `R2` | `ZL` / `ZR` | `Z` / `C` |
| 丢弃存档 / 乱序 / 刷全队列 | `X` | `□` | `Y` | `X` |
| 仅未做新题 | `Y` | `△` | `X` | `Y` |
| 呼出快捷菜单（Quick Access） | `Guide` / `Start` | `PS` / `Options` | `Home` / `+` | `Shift + Tab` |

### 答题竞技场（Arena）

| 功能 | 手柄按键 | 键盘快捷键 |
| :--- | :--- | :--- |
| 选择选项 | 焦点模式：`↑↓` + `A`；直选模式：`X / Y / A / B` | `1-4` / `A-D`（或 `↑↓` + `Enter`） |
| 上一题 / 下一题 | `LB` / `RB`（或 `←` / `→`） | `←` / `→`（或 `[` / `]`） |
| 呼出 AI 解析 | `RT` | `I` |
| 收藏 / 取消收藏 | `LT` | `F` |
| 打开答题卡 | 大屏：`View`；桌面：`Start` | `Tab` |
| 滚动材料 / 题干 | 右摇杆上下推 | 鼠标滚轮 |

---

## 题库获取与导入指南

> **重要说明**：为保持仓库轻量并尊重原题库版权，**本 GitHub 仓库不包含本地数据库（`data/xingce.db`）及全套真题仓库**。首次运行前请按以下任一方式导入题库：

### 方式一：精选真题快速导入（推荐初次体验）
从开源真题库 [ERRRC/xingcezhenti](https://github.com/ERRRC/xingcezhenti) 自动拉取 2026 年国考精选真题及配套公式/题目图片：

```bash
npm run import:seed
```
也可启动软件后在 **「设置」→「题库管理」** 中点击一键导入精选真题。

### 方式二：同步全量历年真题库（数万道真题）
通过 Git 浅克隆 [ERRRC/xingcezhenti](https://github.com/ERRRC/xingcezhenti) 至本地 `data/xingcezhenti-repo/` 并自动解析入库（首次同步视网络情况需要数分钟）：

```bash
npm run import:full
```
同样支持在 **「设置」→「题库管理」** 中点击「同步全量题库」后台自动完成。

### 方式三：自定义导入（Markdown / 文本 / JSON）
在 **「设置」→「自定义导入题库」** 中粘贴或上传个人整理的题目：
- 支持标准 Markdown 试卷格式或简单文本格式（含题干、`A/B/C/D` 选项、`答案：`、`解析：`）。
- 支持 JSON 数组或 `{ paperTitle, module, region, year, questions: [...] }` 结构。

---

## 安装与运行

### 环境要求
- **Node.js >= 22.5**（服务端使用内置 `node:sqlite` 模块，无需额外编译 C++ 扩展）
- **Git**（用于全量题库同步）

### 1. 安装依赖

```bash
npm install
npm --prefix client install
```

### 2. 开发模式运行

```bash
npm run dev
```
- 后端 API 服务运行于 `http://127.0.0.1:3001`
- 前端 Vite 开发服务器默认运行于 `http://localhost:5173`（自动代理 `/api`）

### 3. 生产构建与启动

```bash
npm run build
npm start
```
构建完成后，后端将直接托管 `client/dist`，浏览器访问 `http://127.0.0.1:3001` 即可使用。

> **Windows 快捷启动**：项目根目录提供 `启动刷题软件.vbs` 与 `停止刷题软件.vbs`，在完成 `npm install`、`npm run build` 并导入题库后，可直接双击启动或停止本地服务。

### 4. 运行测试

```bash
npm test
```

---

## 项目结构

```text
.
├── client/                     # React 19 + TypeScript + Vite 前端
│   └── src/
│       ├── bigpicture/         # Steam 大屏幕模式核心模块
│       │   ├── BigPictureShell.tsx      # 大屏幕外壳与 5 大全手柄视图
│       │   ├── QuickAccessDrawer.tsx    # 快捷菜单抽屉与实时手柄测试器
│       │   ├── ControllerGlyph.tsx      # Xbox / PS / Switch 键帽图标系统
│       │   └── bigpicture.css           # 10-foot UI 与大屏做题样式
│       ├── components/         # 通用组件（AI 抽屉、答题卡、草稿纸、ControllerHUD 等）
│       ├── hooks/              # useGamepad.ts 手柄驱动（品牌识别、连发加速、死区、震动）
│       ├── lib/                # API 请求、HTML 净化、Web Audio 合成音效
│       └── pages/              # 桌面模式页面（首页、组卷、答题竞技场、错题本、战绩、设置）
├── server/                     # Express + node:sqlite 后端服务
│   ├── routes/                 # questions / wrongbook / stats / ai / settings / backup
│   ├── db.mjs                  # SQLite 表结构初始化与配置读写
│   ├── gamification.mjs        # 段位、XP、连击与成就解锁引擎
│   ├── importer.mjs            # 精选/全量真题同步与入库脚本
│   ├── parser.mjs              # Markdown 真题与图片路径解析器
│   └── sm2.mjs                 # SM-2 记忆曲线算法
└── tests/                      # API、解析器与 SM-2 算法自动化测试
```

---

## 致谢与参考项目

感谢以下开源项目、设计范式与技术生态为本项目提供的灵感与基础能力支持：

- **开源真题题库**：[ERRRC/xingcezhenti](https://github.com/ERRRC/xingcezhenti) —— 提供结构化的行测历年真题 Markdown 题库及公式/题目配图，支撑本项目的精选与全量题库同步。
- **交互设计参考**：**Steam Big Picture Mode / Steam Deck UI** —— 参考其 10-foot 客厅大屏设计语言、封面轮播、发光焦点框、肩键切页及 Quick Access 快捷菜单交互范式。
- **记忆调度算法**：**SuperMemo SM-2** —— Piotr Wozniak 提出的间隔重复算法，驱动本项目的智能错题复习调度。
- **核心开源框架与库**：[React](https://react.dev/)、[Vite](https://vite.dev/)、[Tailwind CSS](https://tailwindcss.com/)、[Lucide Icons](https://lucide.dev/)、[KaTeX](https://katex.org/)、[react-markdown](https://github.com/remarkjs/react-markdown)、[Express](https://expressjs.com/)，以及 Node.js 内置 `node:sqlite` 与浏览器原生 **Web Gamepad API** / **Web Audio API**。
