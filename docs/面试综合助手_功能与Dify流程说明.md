# 面试综合助手 · 功能介绍与 Dify 流程解析

> 版本：2026-12-02 ｜ 运行环境：本地演示
> 平台入口：<http://localhost:8001>
> 演示账号：`admin / 123456`、`demo / 123456`
> Dify：<http://<YOUR_DIFY_HOST>> ｜ MySQL：`job_parser`
> 说明：Dify API Key 仅保存在 `backend/.env`，本文不展示密钥。

---

## 一、平台一览

面试综合助手是一套面向求职者的 AI 面试准备平台，把「认识自己 → 认识岗位 → 制定计划 → 日常练习 → 模拟面试 → 简历表达」串成一条闭环。

| 模块 | 平台入口 | 一句话说明 |
|---|---|---|
| 能力画像 | 左侧菜单 | 简历/自我介绍 → 能力清单 → 选目标岗位 → 5 个推荐方向 |
| 岗位列表 | 左侧菜单 | 岗位截图解析 + Dify 直连库 CRUD + 面试进度跟踪 |
| 制定学习计划 | 左侧菜单 | 按目标岗位生成 7 天计划，多岗位分组，按天进入练习 |
| 题库练习 | **制定学习计划内（某天「开启今日练习」）** | 当天 3 题 + 四维批改 + 错题本 + 全部完成回写 |
| 面试专项复习 | **岗位列表右侧两列** | 模拟面试官按能力/知识点提问，评分 + 掌握报告 |
| 生成简历与优化 | 左侧菜单 | 上传简历优化，或描述岗位与经历从零生成 |

### 当前左侧菜单顺序

1. 🧭 能力画像
2. 🗂️ 岗位列表
3. 📅 制定学习计划（题库练习是其子页面）
4. 📝 生成简历与优化

> 面试专项复习不是独立菜单，它挂在「岗位列表」每行右侧的「模拟练习 / 掌握报告」两列。
> 题库练习也不再是独立菜单：只有点击「制定学习计划」里某一天的「开启今日练习」，才会进入题库练习页面。

### 近期视觉升级

- 紫蓝渐变主题、玻璃拟态卡片、渐变侧边栏与 logo
- 吸顶毛玻璃页头、渐变页面标题
- 现代按钮 / 表格 / 聊天 / 弹窗 / 滚动条
- 登录页改为左右分栏：左侧品牌渐变介绍，右侧登录表单
- 当前前端资源版本：`v=20261202r`

---

## 二、总体架构

```
浏览器（原生 HTML / CSS / JS）
   │  登录：JWT → HttpOnly Cookie
   │  业务：统一调用 FastAPI
   ▼
FastAPI 后端（端口 8001）
   ├─ 认证 / 用户隔离 / 文件上传
   ├─ 代理 Dify Service API（SSE / blocking）
   ├─ 代理 Dify Service API（简历模块）
   └─ 直接读库（报告 / 历史 / 用户信息）
   ▼
Dify（<YOUR_DIFY_HOST>）
   ├─ Chatflow：学习计划 / 题库练习 / 简历优化
   ├─ Workflow：能力画像 / 岗位 CRUD / 模拟面试
   ├─ LLM：通义千问 qwen3.x / qwen3-vl-plus
   └─ 插件：hjlarry/database、junjiem/db_query
   ▼
MySQL job_parser
   └─ 用户、岗位、能力、计划、题库、练习、错题记录
```

### 关键设计

- 前端不直接访问 Dify / MySQL，统一经过 FastAPI，避免密钥下发浏览器。
- 登录用户 `user_id` 由后端从 Cookie 解出后注入 Dify 输入；所有 SQL 按用户过滤。
- Workflow 类应用走 `/v1/workflows/run`（blocking）；Chatflow 类走 `/v1/chat-messages`（SSE）。
- Dify 的数据库插件直接操作 `job_parser`，后端仍负责鉴权与用户归属校验。
- 前端为原生 HTML/CSS/JS，零构建，后端直接托管静态资源。

### 技术栈

| 层 | 技术 |
|---|---|
| 前端 | 原生 HTML / CSS / JavaScript |
| 后端 | Python 3.12 · FastAPI · SQLAlchemy · httpx |
| AI | Dify · 通义千问（qwen3.8-flash / qwen3.8-max / qwen3-vl-plus） |
| 数据库 | MySQL 8.0（`job_parser`） |
| 插件 | `hjlarry/database`（SQL Execute）、`junjiem/db_query`（SQL 查询） |

---

## 三、功能与 Dify 流程

### 3.1 能力画像

**用户流程**

1. 上传简历（PDF / Word(.docx) / txt / md）或输入一段自我介绍；旧版 `.doc` 需先另存为 `.docx`。
2. Dify 抽取标准能力，写入 `user_ability`。
3. 用户选择 1~3 个目标岗位，写入 `recommend_target`。
4. 系统计算覆盖率，补齐到 5 个推荐就业方向。
5. 首次登录没有 `user_pick` 记录时，强制弹出三步引导：选岗 → 录入能力 → 生成推荐。

**后端接口**

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/interview/profile` | 当前用户能力 + 已选岗位 + 推荐方向 |
| GET | `/api/interview/jobs` | 15 个岗位目录 |
| POST | `/api/interview/pick` | 保存目标岗位（1~3 个） |
| POST | `/api/interview/ability` | 文字描述 → 能力入库 |
| POST | `/api/interview/resume` | 上传简历 → 能力入库 |
| POST | `/api/interview/recommend` | 计算覆盖率并生成 5 个方向 |

**Dify 工作流（4 个 Workflow）**

| 工作流 | 输入 | 步骤（简化） | 输出 |
|---|---|---|---|
| 初次选岗 | `user_id`、`job_ids` | 校验 → 删除旧 `user_pick` → 写入 `recommend_target` | `ok`、`count`、`job_ids` |
| 能力分析 | `user_id`、`description` | LLM 抽取能力 → 匹配能力字典 → 写 `user_ability` | `ability_ids`、`ability_names`、`count` |
| 简历分析 | `user_id`、`resume` 文件 | 文档提取 → LLM 抽取能力 → 写 `user_ability` | 同上 + `resume_text` |
| 补足推荐 | `user_id` | 读 `recommend_target` / `user_ability` / `job_ability` → 计算覆盖率 → 补齐 5 个方向 | `jobs`、`count`、`warning` |

- 依赖关系：01 → 02/03（可多次）→ 04；04 在未选岗时会直接拒绝执行。
- 能力只增不减，便于持续积累。

**数据表**

`job`（15 个岗位）、`ability`（100 项能力）、`job_ability`（174 条关联）、`user_ability`、`recommend_target`。

**验证**

首次引导 11/11 通过：admin 不触发、user1 触发、选岗后 `need_onboarding=false`、简历解析、5 个方向含覆盖率与命中项、数据隔离。

---

### 3.2 岗位列表（含面试专项复习入口）

**用户流程**

1. 点击「＋ 新增解析」，填写岗位链接（必填），上传招聘截图（≤4 张）。
2. Dify 视觉模型提取岗位名称、公司、薪资、地点、经验、学历、技能、职责、要求。
3. Dify 代码节点生成 SQL，直接写入 `job_records`。
4. 列表展示当前用户的记录；点击行查看详情；支持编辑、删除、面试进度跟踪。
5. 列表最右侧两列：
   - **模拟练习**：进入模拟面试官页面。
   - **掌握报告**：进入掌握程度报告，可继续查看历史做题。

**后端接口**

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/parse` | 上传截图 + `job_url` → Dify 解析并 INSERT |
| GET | `/api/records` | 当前用户记录（Dify SELECT） |
| GET | `/api/records/{id}` | 单条详情 |
| PUT | `/api/records/{id}` | 修改记录 / 面试进度（Dify UPDATE） |
| DELETE | `/api/records/{id}` | 删除记录 + 清理图片 |

**Dify 工作流「岗位记录管理-Dify直连库」**

| action | 步骤（简化） |
|---|---|
| `insert` | 视觉 LLM（qwen3-vl-plus）提取字段 → 代码生成 INSERT → `sql_execute` 写库 → 回查新记录 |
| `select` | 代码生成 `SELECT ... WHERE user_id = ?` → `sql_execute` → 返回记录 |
| `update` | 白名单字段 → `UPDATE ... WHERE id = ? AND user_id = ?` |
| `delete` | `DELETE ... WHERE id = ? AND user_id = ?` |

- 插件：`hjlarry/database` 的 `sql_execute`。
- 越权时 SQL 查不到 → 前端返回 404，不泄露记录是否存在。
- 三个面试进度字段只允许「是 / 否」。

**数据表**

`job_records`：`user_id`、岗位名称、公司、薪资、地点、经验、学历、技能(JSON)、职责(JSON)、要求(JSON)、图片路径、岗位链接、三个面试进度字段、创建时间。

**验证**

岗位解析端到端 38/38 通过：鉴权、登录 Cookie、解析入库字段、图片访问、历史倒序、用户隔离、编辑、删除清理图片、前端页面。

---

### 3.3 制定学习计划

**用户流程**

1. 「📋 查看推荐岗位」→ Dify 返回推荐岗位列表（带序号和覆盖率）。
2. 回复序号或岗位名（如 `5` / `Java`）。
3. Dify 生成该岗位的 7 天学习计划：
   - 每天：主题、学习笔记、**默认 3 道练习题**（题目与参考答案写入 `practice_questions`）。
   - 写入 `user_study_plan`（`plan_source='study_plan'`）。
4. 页面下方按岗位标签分组展示：
   - 顶部一行岗位标签，带「已完成 x/7」。
   - 选中岗位后只展示该岗位的 7 天计划。
   - 每天右侧「开启今日练习」→ 带当天题目进入题库练习。
5. 一个用户可以给多个推荐岗位分别生成计划；各岗位计划互不覆盖。

**后端接口**

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/study-plan/chat` | 制定学习计划对话（SSE 代理） |
| GET | `/api/study-plan/days` | 所有岗位的 7 天计划（`{jobs:[...]}`） |
| GET | `/api/study-plan/days/{id}/practice` | 取某天练习题与参考答案 |
| POST | `/api/study-plan/days/{id}/complete` | 标记某天完成 |

**Dify Chatflow「制定学习计划」步骤**

```
用户输入
  → 问题分类器（看岗位 / 选岗位）
  → 方向列表查询（recommend_target）
  → 参数提取器（序号/岗位名 → 真实 job_id）
  → 判断意图（PLAN / EXERCISE / QA）
      ├─ PLAN：意图确认 → 拉取题库素材 → 7 天 JSON
      │        → 代码生成 SQL → 清理旧计划 → 写入 user_study_plan
      │        → LLM 输出 Markdown 课表
      ├─ EXERCISE：查 Day1 数据 → 导师讲解 + 出题
      └─ QA：判卷与追问（点评 / 深挖 / 错题重考）
  → 变量聚合器 → 直接回复
```

**关键适配**

- 4 个 `junjiem/db_query` 节点改到本地 `job_parser`；`hjlarry/database` 显式配置 `db_uri`。
- 题库素材优先 `ia_question`（按岗位能力映射），其次 `question_bank`、`interview_question`；UNION 用 `CONVERT ... COLLATE utf8mb4_unicode_ci` 解决排序规则冲突。
- 列表 SQL 增加 `ROW_NUMBER()` 序号，参数提取器按序号映射真实 `job_id`，不把序号直接当 ID。
- 前端把「5 制定学习计划」归一化成「5」，稳定走 PLAN 分支。
- 计划代码节点按题目标题/ID 匹配，把 `practice_source` / `practice_qid` 写入计划行。
- 生成新计划前只删除该用户该岗位的旧计划，不影响其他岗位。

**数据表**

`user_study_plan`：`user_id`、`job_id`、`plan_day`、`study_topic`、`study_note`、`practice_task`、`plan_source`、`is_completed`、`completed_at`、`practice_source`、`practice_qid`、**`practice_questions`（当天题目 JSON）**、**`completed_questions`（已完成题号 JSON）**。

**验证**

查看岗位 4~5s；生成 7 天计划约 25~30s；多岗位分组实测 3 个岗位（全栈 / Java / 测试）各 7 天、每天 3 题；单题批改约 10~12s，前两题完成当天仍为待完成，第 3 题完成才标记当天完成。

---

### 3.4 题库练习（制定学习计划内）

**入口与定位**

题库练习不再是独立菜单，它是「制定学习计划」的子页面：

```
制定学习计划 → 选择岗位 → 某一天「开启今日练习」 → 题库练习（计划练习模式）
                                                              → 作答批改 → 自动回写完成状态
                                                              → 返回学习计划
```

**用户流程**

1. 在「制定学习计划」页选择岗位，点某天右侧的「开启今日练习」。
2. 进入题库练习页面后，系统带出当天计划指定的题目（默认 3 道）与标准答案。
3. 逐题作答：提交一题 → 四维批改（准确性 / 完整性 / 表达力 / 岗位匹配）→ 该题标记完成 → 点「下一题」继续。
4. 答错自动写入错题本；答对不写。
5. **只有当天所有题目都完成后**，才把该天 `is_completed` 置 1；未全部完成时显示「待完成/继续练习」。
6. 点「返回学习计划」回到计划列表；计划练习模式只保留题目与作答输入。

**后端接口**

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/exam/chat` | 题库练习对话（SSE）；计划练习由前端带 `practice_*` 参数调用 |
| POST | `/api/exam/upload` | （保留）文件题库上传；计划练习模式不开放 |
| GET | `/api/study-plan/days/{id}/practice` | 计划练习取题：返回当天题目列表与每题完成状态 |
| POST | `/api/study-plan/days/{id}/complete` | body: `{question_seq, completed}`；标记单题，全部完成才标记当天 |

**Dify Chatflow「题库练习」步骤**

> 平台入口为计划练习模式：前端把当天题目、参考答案、来源/题目 ID 通过 `practice_question` / `practice_reference` / `practice_source` / `practice_qid` 传入，Chatflow 跳过抽题直接批改。

```
用户输入（计划练习：目标岗位 / 第 N 天 / 用户作答）
  → start（user_id）
  → 聊天解析（目标岗位 / 学习进度 / 错题本 / 用户作答 / 第 N 天）
  → 判断输入方式（文件 / 数据库）
      ├─ 文件：文档提取 → 文件题目解析
      └─ 数据库：读取错题本（合并 user_interview_error / user_exam_error）
  → 10 天排期（plan_9004）
  → 学习计划写库（plan_source='exam'）
  → 抽取今日题：
      user_exam_state（当前题）
      → ia_question（按岗位能力映射，3400 题）
      → interview_question（按能力相关度，712 题）
  → 保存当前题状态
  → 计划缓存分支：
      已作答：读 user_exam_plan（base64）
      未作答：LLM 生成 10 天笔记 → 写缓存
  → 渲染（剥离 <think>、补 JSON 结尾/逐对象打捞、三栏表）
  → 是否已作答？
      ├─ 否：自测卡（今日题 + 参考答案 + 收藏话术）
      └─ 是：四维批改 → 判错 / 生成精确入库 SQL
              → 答错写 user_exam_error / user_interview_error
  → 两张表汇总 → 直接回复
```

**关键修复**

| 问题 | 处理 |
|---|---|
| 模型输出 `<think>` 导致 JSON 解析失败 | 两个 LLM 节点 `enable_thinking=false`；渲染/判题代码再剥离 think |
| 模型偶发漏 JSON 结尾 `]` | 补 `]}` + 从文本中逐个对象打捞 |
| 作答轮重复生成整份计划 | 计划缓存 `user_exam_plan`（base64），作答轮直接读 |
| SQLAlchemy 把 `"day":1` 当绑定参数 | 文本 SQL 冒号转义；计划 JSON 用 base64 |
| 题库更新后旧题目 ID 失效 | 取题接口校验标题，不匹配则按题目文本重新匹配 |
| 计划与题库互相覆盖 | `plan_source` 隔离：`study_plan` / `exam` |

**数据表**

- `user_exam_state`：当前练习题（跨轮次一致）
- `user_exam_plan`：10 天计划缓存
- `user_exam_error`：ia 题库错题
- `user_interview_error`：interview 题库错题
- 题库：`ia_question`（3400 题 / 657 知识点）、`interview_question`（712 题）

**验证**

平台计划练习链路：从 7 天计划某天进入 → 带当天 3 道题 → 逐题批改（每题约 10~12s）→ 单题完成只更新题进度 → 3 题全部完成才回写当天 `is_completed` → 返回学习计划。Dify 引擎侧：首轮约 50s 生成 10 天计划并抽题；作答轮约 12s 同题批改；答对不写库；换岗位重新抽题；AI 岗位兜底 iq 题库；含冒号/多行作答回归通过；文件模式约 43s。

---

### 3.5 面试专项复习（岗位列表右侧）

**用户流程**

1. 在「岗位列表」某一行右侧点击「开始练习」。
2. 进入模拟面试官页面，展示该岗位要求的能力标签和开场白。
3. 点能力标签或直接说「我想练 MySQL」。
4. 一次一题，提交回答后出现评分卡：
   - 分数、档位、本题权重
   - 5 条得分点逐条 ✓ / ◐ / ✗
   - 逐点讲解（第二人称教练口吻）
   - 「下一题」
5. 快捷按钮：跳过这个知识点 / 换个能力 / 结束面试。
6. 点「掌握报告」查看该岗位每项能力的掌握度与颜色；报告页可进「历史做题」。

**后端接口**

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/review/open` | 开场（body: `job_record_id`） |
| POST | `/api/review/question` | 出题（掌握度 / 去重 / 换能力） |
| POST | `/api/review/answer` | 判分 + 写入 `ia_practice_record` |
| GET | `/api/review/report?job_record_id=` | 掌握报告 |
| GET | `/api/review/history?job_record_id=` | 历史做题 |

**Dify 工作流（3 个 Workflow）**

| 工作流 | 输入 | 步骤（简化） | 输出 |
|---|---|---|---|
| 模拟面试-开场 | `user_id`、`job_id`、`skills` | 清洗技能 → SQL 查 `ia_skill_map` → 整理能力清单 + 开场白 | `opening`、`abilities`、`ability_ids` |
| 模拟面试-出题 | `user_id`、`job_id`、`ability_ids`、`ability_id`、`excluded_kp_ids`、`asked_question_ids`、`switch_from`、`prefer_ability_id` | SQL 查知识点/题目/练习统计 → 代码决策（掌握度过滤、去重、换能力） | `status`、`notice`、题目、知识点、`kp_done`、`kp_bank` |
| 模拟面试-判分 | `user_id`、`job_id`、`question_id`、`user_input` | 取题与得分点 → 意图判断 → 按 5 个得分点判 hit/partial/miss → 代码算权重 → 写 `ia_practice_record` → 逐点讲解 | `type`、`score`、`weight`、`level`、`hits`、`explanation`、`written` |

**评分口径**

| 档位 | 分数 | 权重 |
|---|---|---|
| 优秀 | ≥80 | 1.0 |
| 普通 | 60~79 | 0.7 |
| 不熟悉 | 30~59 | 0.4 |
| 完全不懂 | <30 | 0.0 |

- 分数 =（命中数 + 0.5 × 部分命中数）÷ 5 × 100，由代码按命中率重算。
- 掌握度 = `SUM(weight) / COUNT(*) × 100`，按「用户 + 岗位记录 + 知识点」聚合。
- 跳过知识点、换能力、结束面试不写库。

**数据表**

`ia_skill_map`（134）、`ia_knowledge_point`（657）、`ia_question`（3400）、`ia_practice_record`（练习流水，权重 1.0/0.7/0.4/0.0）。

**验证**

开场 0.9s、出题 1.7s、判分约 16s；跳过/结束 `written=0`；点名切换 Redis 正常；报告/历史接口正常；岗位记录维度按 `job_records.id` 隔离。

---

### 3.6 生成简历与优化

**用户流程**

1. 填写目标岗位并上传简历（PDF / Word(.docx) / txt / md）→ 针对目标岗位优化；旧版 `.doc` 需先另存为 `.docx`。
2. 或直接描述岗位与经历 → 从零生成简历。
3. 聊天式流式返回 Markdown，可继续追问修改。
4. 优化节点使用「文档提取器」提取的简历正文；工作流失败时前端会显示明确错误。

**后端接口**

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/resume-gen/upload` | 上传简历（PDF/Word(.docx)/txt/md）→ Dify file_id；旧版 `.doc` 返回 400 |
| POST | `/api/resume-gen/chat` | 对话（SSE 代理）；优化时 query 带「目标岗位：…」前缀 |

**Dify Chatflow「简历生成与优化」步骤**

```
用户输入（文本 / 文件）
  → 文件上传 / 文本解析
  → 知识检索（简历写作指南 + 用户简历样本）
  → LLM 生成 / 优化简历
  → 流式回答（Markdown）
  → 多轮追问修改
```

- 简历模块已统一使用 Service API（`/v1/chat-messages`），不再依赖 Dify 控制台账号密码。
- 知识库：简历写作指南（含用户上传的 5 份简历样本）。
- 两种模式：上传优化 / 描述生成。
- **2026-12-03 修复**：优化节点改为引用「文档提取器」输出（`1796098614204.text`）而非 `sys.files`，避免用知识库示例简历冒充用户简历；前端上传优化时必须填写目标岗位，工作流失败时会显示明确错误。

---

## 四、Dify 应用总表

| 模块 | 应用名 | app_id | 类型 | 调用方式 |
|---|---|---|---|---|
| 能力画像 | 初次选岗 | `<APP_ID>` | Workflow | Service API |
| 能力画像 | 能力分析 | `<APP_ID>` | Workflow | Service API |
| 能力画像 | 简历分析 | `<APP_ID>` | Workflow | Service API |
| 能力画像 | 补足推荐 | `<APP_ID>` | Workflow | Service API |
| 岗位解析 | 岗位记录管理-Dify直连库 | `<APP_ID>` | Workflow | Service API |
| 岗位解析 | 岗位截图解析-API版（可选） | `<APP_ID>` | Workflow | Service API |
| 简历 | 简历生成与优化 | `<APP_ID>` | Chatflow | Service API |
| 学习计划 | 制定学习计划 | `<APP_ID>` | Chatflow | Service API |
| 题库练习 | 题库练习 | `<APP_ID>` | Chatflow | Service API |
| 模拟面试 | 模拟面试-开场 | `<APP_ID>` | Workflow | Service API |
| 模拟面试 | 模拟面试-出题 | `<APP_ID>` | Workflow | Service API |
| 模拟面试 | 模拟面试-判分 | `<APP_ID>` | Workflow | Service API |

- 模型：通义千问系列；题库练习/模拟面试关闭了思考；岗位截图使用 `qwen3-vl-plus`。
- API Key 统一放在 `backend/.env`，前端不可见。
- 插件：`hjlarry/database`（写库 / SQL Execute）、`junjiem/db_query`（查询）。

---

## 五、数据库表清单

| 数据域 | 表 | 说明 |
|---|---|---|
| 用户 | `users` | 账号、密码哈希、姓名 |
| 岗位记录 | `job_records` | 截图解析结果、岗位链接、面试进度 |
| 岗位目录 | `job` | 15 个标准岗位 |
| 能力 | `ability` | 100 项能力字典 |
| 岗位能力 | `job_ability` | 174 条岗位-能力关联 |
| 用户能力 | `user_ability` | 用户已具备能力 |
| 推荐方向 | `recommend_target` | 用户目标岗位 / 系统推荐 + 覆盖率 |
| 学习计划 | `user_study_plan` | 多岗位 7 天计划（每天 3 题）+ 题目完成状态 + 10 天排期（`plan_source` 隔离） |
| 题库 | `ia_skill_map` | 134 条技能词 → 能力 |
| 题库 | `ia_knowledge_point` | 657 个知识点 |
| 题库 | `ia_question` | 3400 道题（每题 5 个得分点） |
| 练习 | `ia_practice_record` | 模拟面试作答流水（权重 1.0/0.7/0.4/0.0） |
| 题库练习 | `interview_question` | 712 题（AI / 数据 / Python 等） |
| 题库练习 | `question_bank` | 备用题库 |
| 题库练习 | `user_exam_state` | 当前练习题状态 |
| 题库练习 | `user_exam_plan` | 10 天计划缓存 |
| 题库练习 | `user_exam_error` | ia 题库错题 |
| 题库练习 | `user_interview_error` | interview 题库错题 |

---

## 六、用户隔离与安全

- 登录密码：pbkdf2_sha256，10 万次迭代。
- JWT 存 HttpOnly Cookie，前端 JS 不可读。
- 所有业务请求由后端从 Cookie 解出 `user_id`，再注入 Dify 输入。
- 岗位相关 SQL 强制 `WHERE user_id = ?`；越权查不到 → 404 / 403。
- Dify API Key 仅存 `backend/.env`，不下发浏览器。
- 上传限制：图片 ≤4 张 / 单张 ≤10MB；简历 ≤15MB；文档类型白名单。
- 判分接口 15 秒内同用户同岗位同题重复提交返回 409，防连点重复写库。
- 模拟面试入口按 `job_records` 归属校验，不能访问他人岗位记录。

---

## 七、运行与演示

### 启动

```bash
cd D:\heima\code\workspace\agent\job-parser\backend
.venv\Scripts\python.exe run.py     # 端口 8001
```

浏览器访问：<http://localhost:8001>
演示账号：`admin / 123456`、`demo / 123456`

Dify：<http://<YOUR_DIFY_HOST>>
MySQL：`127.0.0.1:3306` / `job_parser`

### 5~8 分钟演示脚本

1. **登录**：展示左侧菜单与整体视觉。
2. **能力画像**：查看已有能力、目标岗位与推荐方向（默认首页）。
3. **岗位列表**：展示一条已解析岗位；说明右侧「模拟练习 / 掌握报告」两列；点开详情看面试进度。
4. **制定学习计划**：
   - 查看推荐岗位 → 选一个岗位 → 生成 7 天计划。
   - 顶部岗位标签切换；每天右侧「开启今日练习」。
5. **题库练习**：
   - 点某天「开启今日练习」→ 进入计划练习 → 作答 → 看评分卡。
   - 说明错题本、计划缓存、文件模式。
6. **面试专项复习**：
   - 回岗位列表 → 开始练习 → 选能力 → 作答 → 评分卡 + 逐点讲解。
   - 掌握报告 → 历史做题。
7. **简历优化**：上传一份简历或描述岗位，展示流式生成。
8. **总结**：闭环、Dify 模块化、数据沉淀。

---

## 八、验证结果（摘要）

| 模块 | 验证 |
|---|---|
| 岗位解析 | 端到端 38/38 通过 |
| 能力画像 | 首次引导 11/11 通过 |
| 制定学习计划 | 查看岗位 4~5s；7 天计划 ~25s；多岗位分组 3 组；计划练习批改 ~10s |
| 题库练习 | 首轮 ~50s；作答轮 ~12s；答对不写库；换岗重新抽题；文件模式 ~43s |
| 面试专项复习 | 开场 0.9s；出题 1.7s；判分 ~16s；跳过/结束/换能力正常；报告/历史正常 |
| 简历生成与优化 | 上传优化 + 无文件生成两分支实测通过 |

---

## 九、已知限制与后续规划

**已知限制**

- 模拟面试判分由模型判断，同一答案多次可能有轻微差异；分数已用「得分点命中率」重算降低波动。
- 判分需要两次模型调用，约 15~25 秒，属于正常范围。
- 题库覆盖 98/100 个能力，`小程序开发`、`gRPC` 暂无题。
- 岗位截图解析依赖截图清晰度；模糊图会出现「未识别」。
- 简历模块使用 Service API；知识库检索结果通过「知识库文本整理」代码节点转成纯文本，避免附件触发 `Invalid upload file`。
- 计划练习如果某天没有匹配到题库 ID，会退化为「题面 + 学习笔记」批改。

**后续可以继续做**

- 语音模拟面试（语音识别 + 合成）
- 题库持续扩充（按岗位/能力/知识点）
- 简历模板与 Word / PDF 导出
- 学习数据看板（能力变化、计划完成率、练习趋势）
- 岗位匹配度与简历投递建议联动

---

> 本文与《面试综合助手_介绍演示.pptx》配套使用；PPT 每页都带演讲备注。
