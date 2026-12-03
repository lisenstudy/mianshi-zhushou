# 面试综合助手（mianshi-zhushou）

一个面向求职场景的 AI 面试综合助手：岗位解析、能力画像、简历优化、学习计划、题库练习、模拟面试，全部打通到 Dify 工作流与 MySQL。

> 技术栈：FastAPI + MySQL 8.0 + Dify 1.14.0 + 通义千问（Tongyi）+ 原生 HTML/CSS/JS

[![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Dify](https://img.shields.io/badge/Dify-1.14.0-6C5CE7)](https://dify.ai/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

---

## 功能概览

| 模块 | 能力 | 依赖 |
|---|---|---|
| 🧭 能力画像 | 上传简历/文字描述 → AI 识别能力 → 选择目标岗位 → 生成 5 个推荐就业方向 | Dify 4 个工作流 + MySQL |
| 🗂️ 岗位列表 | 上传招聘岗位截图 → 视觉模型解析 → Dify 直连 MySQL 增删改查 → 面试进度跟踪 | Dify 岗位解析 + CRUD |
| 📅 制定学习计划 | 选择推荐岗位 → 生成 7 天学习计划（每天 3 道题）→ 按岗位分组展示 | Dify Chatflow |
| 📚 题库练习 | 从某天「开启今日练习」进入 → 逐题批改 → 全部完成才回写当天状态 | Dify Chatflow |
| 📝 生成简历与优化 | 填写目标岗位 + 上传 `.docx` → 优化现有简历；或直接描述经历从零生成 | Dify Chatflow（Service API） |
| 🎤 模拟面试 | 岗位列表右侧「模拟练习 / 掌握报告」→ 开场、出题、判分、报告、历史 | Dify 3 个工作流 |

> 详细功能说明、Dify 节点讲解、演示文稿都在 `docs/` 目录。

---

## 架构

```mermaid
flowchart LR
    B[浏览器<br/>HTML/CSS/JS] -->|/api/*| F[FastAPI 后端<br/>JWT + 业务校验]
    F -->|SQLAlchemy| M[(MySQL 8.0<br/>job_parser)]
    F -->|Service API<br/>SSE / blocking| D[Dify 1.14.0]
    D -->|LLM / 视觉 / 检索| Q[通义千问<br/>DashScope]
    D -->|数据库插件| M
```

- 前端不直接访问 Dify 或 MySQL，统一由 FastAPI 代理。
- 所有 Dify SQL 节点按当前登录用户 `user_id` 过滤。
- Dify 工作流统一通过 **Service API** 调用；简历模块也已切换为 Service API，不需要 Dify 控制台账号密码。

---

## 快速开始

完整步骤见 **[docs/部署指南.md](docs/部署指南.md)**。最短路径：

1. 安装 Python 3.12、MySQL 8.0、Dify 1.14.0；
2. 导入 `database/full_dump.sql`；
3. 在 Dify 安装插件：`langgenius/tongyi`、`hjlarry/database`、`junjiem/db_query`；
4. 导入 `dify/workflows/` 下的 12 个应用并发布；
5. 创建知识库「简历写作指南」，上传 `dify/knowledge-base/` 文件；
6. 修改工作流中的数据库连接、知识库绑定、模型名称；
7. 为每个应用生成 API Key，填入 `backend/.env`；
8. 启动后端：

```bash
cd backend
python -m venv .venv
# Windows
.venv\Scripts\activate
# Linux / macOS
source .venv/bin/activate

pip install -r requirements.txt
copy .env.example .env   # Windows
# cp .env.example .env   # Linux / macOS
python run.py
```

打开 <http://127.0.0.1:8001>，使用演示账号登录：

| 账号 | 密码 |
|---|---|
| `admin` | `123456` |
| `demo` | `123456` |

> 演示账号仅用于本地体验，生产环境请立即修改密码与 `SECRET_KEY`。

---

## Dify 应用清单

| 模块 | 应用 | 类型 | `.env` 变量 |
|---|---|---|---|
| 能力画像 | 初次选岗 | Workflow | `DIFY_PICK_KEY` |
| 能力画像 | 能力分析 | Workflow | `DIFY_ABILITY_KEY` |
| 能力画像 | 简历分析 | Workflow | `DIFY_RESUME_KEY` |
| 能力画像 | 补足推荐 | Workflow | `DIFY_RECOMMEND_KEY` |
| 岗位解析 | 岗位记录管理-Dify直连库 | Workflow | `DIFY_CRUD_APP_KEY` |
| 岗位解析 | 岗位截图解析-API版 | Workflow | `DIFY_APP_KEY` |
| 简历 | 简历生成与优化 | Chatflow | `DIFY_RESUME_GEN_APP_KEY` |
| 学习计划 | 制定学习计划 | Chatflow | `DIFY_STUDY_PLAN_APP_KEY` |
| 题库练习 | 题库练习 | Chatflow | `DIFY_EXAM_APP_KEY` |
| 模拟面试 | 模拟面试-开场 | Workflow | `DIFY_REVIEW_OPEN_KEY` |
| 模拟面试 | 模拟面试-出题 | Workflow | `DIFY_REVIEW_QUESTION_KEY` |
| 模拟面试 | 模拟面试-判分 | Workflow | `DIFY_REVIEW_GRADE_KEY` |

附加应用（可选）：`dify/extras/` 下的岗位截图解析助手、岗位能力分析 Agent，单独说明，不在主平台运行链路中。

---

## 目录结构

```text
mianshi-zhushou/
├─ backend/                 # FastAPI 后端（含 .env.example）
├─ frontend/                # 原生前端（后端托管）
├─ database/                # 完整数据库 dump
├─ dify/
│  ├─ workflows/            # 12 个主应用 DSL（已脱敏）
│  ├─ extras/               # 3 个附加应用 DSL
│  └─ knowledge-base/       # 简历写作指南素材
├─ docs/                    # 部署、配置、注意事项、FAQ、PPT、演讲稿
├─ scripts/                 # 辅助脚本
├─ LICENSE                  # MIT
└─ README.md
```

---

## 界面与演示

- `docs/面试综合助手_介绍演示_v2.pptx`：完整功能演示（含界面截图）
- `docs/面试综合助手_演讲文稿.md`：逐页演讲稿
- `docs/Dify节点讲解_制定学习计划与题库练习.md`：两个核心 Chatflow 的逐节点说明
- `docs/面试综合助手_功能与Dify流程说明.md`：平台功能与 Dify 流程总览

---

## 常见问题

- **上传 `.doc` 报错？** 旧版 `.doc` 无法被 Dify 文档提取器解析，请另存为 `.docx` 后上传。
- **简历优化必须填写目标岗位？** 是。上传简历时前端要求填写「目标岗位」，用于岗位分析和定向优化。
- **Dify 报 `Invalid upload file`？** 本仓库的简历工作流已通过「知识库文本整理」代码节点规避该问题；请确保导入的是本仓库 `dify/workflows/` 中的版本，并已发布应用。
- **数据库连接失败？** 检查 Dify 容器能否访问 MySQL；Windows/Mac Docker 可用 `host.docker.internal`，Linux 可用宿主机 IP。
- 更多问题见 **[docs/FAQ.md](docs/FAQ.md)**。

---

## 安全说明

- 仓库中**不包含任何真实 API Key、数据库密码、Dify 控制台账号**。
- `.env` 已被 `.gitignore` 忽略；请勿提交。
- `.env.example` 中所有 Key 均为占位符。
- 演示数据、知识库示例简历、PPT 仅用于功能演示；生产环境请替换为自有数据并遵守相关隐私法规。

---

## 许可证

本项目使用 [MIT License](LICENSE)。

第三方组件与素材说明见 [NOTICE](NOTICE)。
