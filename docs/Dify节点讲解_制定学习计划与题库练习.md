# Dify 工作流节点讲解：制定学习计划 & 题库练习

> 适用版本：2026-12-03（制定学习计划 v1.7，每日 3 题；题库练习 v3.5+）
> 建议打开 Dify → 工作室 → 对应应用 → 编排，按节点 ID / 标题对照阅读。
> 本文只讲“每个节点做什么、输入输出是什么、为什么这么设计”，不要求背代码。

---

## 0. 先看几个通用概念

在 Dify 画布上，节点之间的连接线代表执行顺序，节点里的 `{{#节点ID.字段#}}` 代表引用某个上游节点的输出。

| 概念 | 说明 |
|---|---|
| `start` | 流程入口，声明输入变量 |
| `llm` | 调用大模型，有 system / user 提示词，输出通常是 `text` |
| `code` | 执行 Python 代码，输入是上游变量，输出是自定义字段 |
| `tool` | 调用插件工具，本平台主要是 `hjlarry/database` 和 `junjiem/db_query` |
| `if-else` | 条件分支，按变量值走不同分支 |
| `question-classifier` | 让模型把用户输入分到预设类别 |
| `parameter-extractor` | 让模型从文本中抽取结构化参数（如 job_id） |
| `variable-aggregator` | 多条互斥分支汇合，取实际执行分支的值 |
| `document-extractor` | 从上传的 PDF/Word/txt 提取文本 |
| `answer` | 最终输出给用户的内容 |

另外：

- `{{#sys.query#}}` 是用户本轮聊天输入；`{{#sys.files#}}` 是本轮上传文件。
- 实际运行时，Dify 画布上点任意节点，都能在右侧看到该节点的 **输入 / 输出 / 耗时 / 错误**，这是排查问题最快的方式。

---

# 一、制定学习计划

应用 ID：`<APP_ID>`
作用：根据用户的推荐岗位，生成该岗位的 7 天学习计划（每天 3 道题），并写入 `user_study_plan`。

## 1.1 执行总图

```mermaid
flowchart TD
    A[start 用户输入] --> B[问题分类器]
    B -- 1 看岗位 --> C[方向列表查询]
    C --> D[展示岗位列表]
    D --> E[直接回复 2]

    B -- 2 选岗位/要练习 --> F[方向列表查询 1]
    F --> G[参数提取器]
    G --> H{条件分支 2\njob_id 为空?}
    H -- true --> I[直接回复 4 没听懂]
    H -- false --> J[判断意图]

    J --> K{条件分支\nPLAN/EXERCISE/QA}
    K -- PLAN --> L[意图识别与方向确认]
    L --> M[拉取题库素材]
    M --> N[每日学习清单]
    N --> O[代码执行\n组 SQL + 每天选 3 题]
    O --> P[清理旧计划]
    P --> Q[SQL Execute 写入计划]
    Q --> R[输出课表给用户]

    K -- EXERCISE --> S[SQL查询 Day1]
    S --> T[开始今日练习]

    K -- QA --> U[判卷与追问]

    K -- false --> V[直接回复 3 没听懂]

    R --> W[变量聚合器]
    T --> W
    U --> W
    W --> X[直接回复]
```

## 1.2 节点清单

| 节点 ID | 类型 | 标题 | 一句话作用 |
|---|---|---|---|
| `1796098052345` | start | 用户输入 | 接收 `user_id` |
| `1796202479484` | question-classifier | 问题分类器 | 判断是“看岗位”还是“选岗位/要练习” |
| `1796194003587` | tool | 方向列表查询 | 查用户推荐岗位（分支 1） |
| `1796194242004` | llm | 展示岗位列表 | 把岗位列表友好地展示给用户 |
| `1796196334875` | answer | 直接回复 2 | 输出岗位列表 |
| `17962000827390` | tool | 方向列表查询 (1) | 再查一次推荐岗位（分支 2，供选岗用） |
| `1796200203979` | parameter-extractor | 参数提取器 | 从用户回复中提取真实 `job_id` |
| `1796200406868` | if-else | 条件分支 2 | job_id 为空则没听懂 |
| `1796200493344` | answer | 直接回复 4 | 提示用户重新选择 |
| `1796112850440` | llm | 判断意图 | 判断 PLAN / EXERCISE / QA |
| `1796112899641` | if-else | 条件分支 | 按意图分三条路 |
| `1796108300264` | llm | 意图识别与方向确认 | 生成“正在定制计划”的确认语（流程过渡） |
| `1796098511628` | tool | 拉取题库素材 | 按 job_id 取最多 30 道题 |
| `1796108621769` | llm | 每日学习清单 | 生成 7 天笔记 + 每天 3 道练习 |
| `1796108909289` | code | 代码执行 | 解析 JSON、选 3 题/天、拼 INSERT SQL |
| `study_del_1796203000010` | tool | SQL · 清理旧计划 | 删除该用户该岗位的旧 7 天计划 |
| `1796182928062` | tool | SQL Execute | 执行代码生成的 INSERT |
| `1796109377619` | llm | 输出课表给用户 | 把计划转成 Markdown 课表 |
| `1796113678260` | tool | SQL查询 | EXERCISE 分支：查 Day 1 数据 |
| `1796112972158` | llm | 开始今日练习 | EXERCISE 分支：讲解 + 出题 |
| `1796113436270` | llm | 判卷与追问 | QA 分支：点评、追问、错题重考 |
| `1796115302553` | variable-aggregator | 变量聚合器 | 汇合 PLAN / EXERCISE / QA 的输出 |
| `1796114597097` | answer | 直接回复 | 输出最终内容 |
| `1796196967652` | answer | 直接回复 3 | “没听懂”兜底 |

## 1.3 逐节点讲解

### 入口与选岗

#### ① 用户输入 `1796098052345`（start）
- **输入**：`user_id`（number，必填）。
- **输出**：`user_id`。
- **作用**：后端调用时把当前登录用户 ID 传进来，后续所有 SQL 都按这个用户过滤。
- **下游**：问题分类器。

#### ② 问题分类器 `1796202479484`
- **输入**：`sys.query`（用户本轮聊天）。
- **输出**：`class_id` / `class_name`，只有 1 或 2。
- **类别设计**：
  - **1**：用户刚进入、打招呼、想看推荐岗位、想查看/制定整体计划，且**没有**给出具体岗位序号或名称。
  - **2**：用户给出了具体岗位序号（如 1/2/3）或岗位名称（如 Java、前端、产品经理），即使同时说了“制定计划/开始学习”；或者明确要开始做题/练习/测试/模拟面试；或者是在回答上一轮技术问题。
- **作用**：决定先“展示岗位”还是直接“解析选岗”。
- **下游**：1 → 方向列表查询；2 → 方向列表查询 (1)。

#### ③ 方向列表查询 `1796194003587`（tool）
- **输入**：`user_id`。
- **SQL 逻辑**：
  ```sql
  SELECT ROW_NUMBER() OVER (ORDER BY r.coverage_rate DESC) AS seq,
         r.job_id, j.name AS job_name, r.coverage_rate, r.source
  FROM recommend_target r JOIN job j ON r.job_id = j.id
  WHERE r.user_id = {{#user_id#}}
  ORDER BY r.coverage_rate DESC;
  ```
- **作用**：查出用户推荐岗位，并给出**列表序号 seq**（不是 job_id），方便用户按“第 5 个”选择。
- **下游**：展示岗位列表。

#### ④ 展示岗位列表 `1796194242004`（llm）
- **输入**：方向列表查询的文本结果 / `sys.query`。
- **提示词要求**：以有序列表展示岗位 + 覆盖率，询问用户想针对哪个岗位学习；**不生成计划**。
- **作用**：把表格结果变成用户能看懂的自然语言列表。
- **下游**：直接回复 2。

#### ⑤ 直接回复 2 `1796196334875`（answer）
- **输出**：`{{#1796194242004.text#}}`。
- **作用**：把 LLM 生成的岗位列表返回给用户。

#### ⑥ 方向列表查询 (1) `17962000827390`（tool）
- **与 ③ 几乎相同**：同一份 SQL，再查一次推荐岗位。
- **为什么再查一次**：后面的“参数提取器”需要把用户回复的序号/名称映射到真实 job_id，需要最新列表作为上下文。
- **下游**：参数提取器。

#### ⑦ 参数提取器 `1796200203979`
- **输入**：`sys.query` + 方向列表查询 (1) 的文本。
- **提取字段**：`target_job_id`（string）。
- **指令要点**：
  1. 用户回复序号（如“5”“第5个”）→ 取 **seq 等于该数字那一行** 的 job_id，不能把序号直接当 job_id。
  2. 用户回复岗位名称 → 匹配 job_name 包含该名称那一行。
  3. 无法匹配 → 输出“无”。
- **为什么单独用参数提取器**：模型做“文本 → 结构化 ID”比用代码正则更稳；同时把“序号 → job_id”的规则写死在提示词里。
- **下游**：条件分支 2。

#### ⑧ 条件分支 2 `1796200406868`（if-else）
- **条件**：`target_job_id` 为空。
- **true**：直接回复 4（没听懂）；**false**：判断意图。
- **作用**：用户没选清楚时直接兜底，避免后续用空 job_id 查库。

#### ⑨ 直接回复 4 `1796200493344`（answer）
- **输出**：`抱歉，我没听懂您的选择，请回复对应的数字或岗位名称`。

### 意图判断

#### ⑩ 判断意图 `1796112850440`（llm）
- **输入**：`sys.query` + `target_job_id`。
- **输出**：只输出一个英文单词：`PLAN` / `EXERCISE` / `QA`。
  - PLAN：查看、制定、安排该岗位的学习计划，或只是确认岗位。
  - EXERCISE：想开始练习、做题。
  - QA：在问该岗位的技术问题。
- **下游**：条件分支。

#### ⑪ 条件分支 `1796112899641`（if-else）
- **条件**：
  - 文本包含 `PLAN` → 意图识别与方向确认。
  - 文本包含 `EXERCISE` → SQL查询。
  - 文本包含 `QA` → 判卷与追问。
  - 都不满足 → 直接回复 3（“没听懂”）。
- **作用**：三路分流；平台页面主要走 PLAN。

### PLAN 分支（核心：生成 7 天计划）

#### ⑫ 意图识别与方向确认 `1796108300264`（llm）
- **输入**：`sys.query`。
- **输出**：一段确认语，例如“好的，正在为您量身定制学习计划...”，并要求模型输出 `{"status": "ready"}`。
- **注意**：这个节点的输出**没有被后续节点引用**，它更像一个“过渡/确认”步骤；真正写库的是后面的链路。它仍然会消耗一次模型调用。

#### ⑬ 拉取题库素材 `1796098511628`（tool）
- **输入**：`target_job_id`。
- **SQL 逻辑**（优先级从高到低）：
  1. `ia_question`：按 `job_ability` 找到该岗位的能力，再取题库（3400 题）；
  2. `question_bank`：该岗位的备用题库；
  3. `interview_question`：如果前两类都没有该岗位的题，才兜底。
- **注意**：
  - 三类表排序规则不同，UNION 必须用 `CONVERT(... USING utf8mb4) COLLATE utf8mb4_unicode_ci`，否则报 `Illegal mix of collations`。
  - 查询末尾 `LIMIT 30`：给 7 天 × 3 题留足素材。
- **下游**：每日学习清单。

#### ⑭ 每日学习清单 `1796108621769`（llm）
- **输入**：`target_job_id` + 题库素材文本。
- **输出**：**纯 JSON 数组**，7 个对象，每个对象：
  ```json
  {
    "plan_day": 1,
    "study_topic": "主题",
    "study_note": "知识点/岗位举例/错题复盘/可复用话术",
    "practice_task": "1. 题目一；2. 题目二；3. 题目三"
  }
  ```
- **提示词要求**：每天至少 3 道练习题，优先从题库素材中挑；不要 Markdown 代码块。
- **注意**：模型仍可能输出 `<think>` 或漏 JSON 结尾；后面的代码节点会兜底修复。
- **下游**：代码执行。

#### ⑮ 代码执行 `1796108909289`（code，最关键）
- **输入**：
  - `studyList`：每日学习清单 LLM 的原文；
  - `user_id`、`job_id`；
  - `material_text`：题库素材的 Markdown 表格。
- **代码做的事**：
  1. `_strip_think`：剥离 `<think>...</think>`；
  2. 提取第一个 `[` 到最后一个 `]`，`json.loads` 解析 7 天计划；
  3. `_materials`：把素材 Markdown 表格解析成 `{source, qid, title, ref}`；
  4. `_pick`：为每天选 3 道题：
     - 先匹配 LLM `practice_task` 里点名出现的题目；
     - 再匹配 `practice_task` 里出现的题库 ID；
     - 不足 3 道时，按“主题 + 笔记 + 任务”和题干的字符重合度补足；
     - 跨天去重（`used` 集合）。
  5. 组装 `practice_questions` JSON：`[{seq, source, qid, question, reference}]`；
  6. 生成 `INSERT INTO user_study_plan (...)`：
     - 普通字段：user_id、job_id、plan_day、study_topic、study_note、practice_task；
     - `practice_source` / `practice_qid`：第一道题；
     - `practice_questions`：3 道题 JSON；
     - `completed_questions`：`[]`；
     - `plan_source='study_plan'`、`is_completed=0`；
  7. `_esc` 对文本做 SQL 转义：反斜杠、单引号、**冒号**（避免 SQLAlchemy 把 `"day":1` 当绑定参数）。
- **输出**：`sql_str`（完整 INSERT）、`status`。
- **下游**：SQL · 清理旧计划。

#### ⑯ SQL · 清理旧计划 `study_del_1796203000010`（tool）
- **SQL**：
  ```sql
  DELETE FROM user_study_plan
  WHERE user_id = {{#user_id#}}
    AND job_id = '{{#target_job_id#}}'
    AND plan_source = 'study_plan';
  ```
- **作用**：重新生成某岗位计划前，先删除该用户该岗位的旧 7 天计划；**只删 study_plan 来源**，不影响题库练习的 exam 排期。
- **下游**：SQL Execute。

#### ⑰ SQL Execute `1796182928062`（tool）
- **输入**：`{{#1796108909289.sql_str#}}`。
- **作用**：执行 INSERT，把 7 天计划（含每天 3 题 JSON）写入 `user_study_plan`。
- **下游**：输出课表给用户。

#### ⑱ 输出课表给用户 `1796109377619`（llm）
- **输入**：每日学习清单的 JSON 原文。
- **输出**：Markdown 课表，列为 天数 / 学习主题 / 学习笔记 / 对应练习，并提示“学习计划已同步至系统”。
- **注意**：写库是否成功由前面的 SQL Execute 决定；这个节点只负责展示。

### EXERCISE 分支（应用内聊天路径）

#### ⑲ SQL查询 `1796113678260`（tool）
- **输入**：`target_job_id`、`user_id`。
- **SQL**：查 `user_study_plan` 中该用户该岗位 `plan_day=1`、`plan_source='study_plan'` 的最新一条，取 `study_note` 与 `practice_task`。
- **下游**：开始今日练习。

#### ⑳ 开始今日练习 `1796112972158`（llm）
- **输入**：Day 1 数据。
- **作用**：像导师一样讲解当天学习笔记，并抛出练习题。
- **注意**：这个分支是“在制定学习计划聊天里直接说开始练习”时走的；**平台页面的每日「开启今日练习」走的是题库练习应用**，不是这个节点。

### QA 分支

#### ㉑ 判卷与追问 `1796113436270`（llm）
- **输入**：`sys.query`。
- **作用**：识别用户是“刚开始练习”还是“在回答上一轮问题”；给出点评、追问，并做错题重考。
- **注意**：这是 Dify 应用内的通用问答/判卷路径，平台当前没有把它作为主流程。

### 汇总

#### ㉒ 变量聚合器 `1796115302553`
- **变量**：`开始今日练习.text`、`判卷与追问.text`、`输出课表给用户.text`。
- **作用**：三条互斥分支只会有实际执行的那条，聚合器取出它的文本。

#### ㉓ 直接回复 `1796114597097`
- **输出**：`{{#1796115302553.output#}}`。

#### ㉔ 直接回复 3 `1796196967652`
- **输出**：`没听懂`（意图三者都不是时兜底）。

## 1.4 关键变量与表

| 变量 | 来源 | 用途 |
|---|---|---|
| `user_id` | start | 所有 SQL 的用户过滤 |
| `target_job_id` | 参数提取器 | 查题库素材、写计划 |
| `studyList` | 每日学习清单 | 7 天 JSON |
| `material_text` | 拉取题库素材 | 题目素材 |
| `sql_str` | 代码执行 | 写入计划 |
| `practice_questions` | 代码执行写入列 | 每天 3 题 JSON |
| `completed_questions` | 代码执行写入列 | 已完成题号 |

## 1.5 常见坑

1. **分类器误判**：带序号 + “制定计划”可能被分到“看岗位”；平台前端会把“5 制定学习计划”归一化成“5”。
2. **参数提取器把序号当 job_id**：提示词明确要求按 seq 映射；列表 SQL 必须带 `ROW_NUMBER()`。
3. **模型输出 `<think>` 或漏 `]`**：代码节点必须剥离 think、修复 JSON；不要只依赖模型。
4. **SQL 绑定参数冲突**：动态 SQL 里的 `:` 必须转义（代码里的 `_esc`），否则 SQLAlchemy 会把 `"day":1` 当参数。
5. **计划全是 1 道题**：检查素材查询 `LIMIT`、代码里的 `_pick` 和提示词“每天至少 3 道”。
6. **旧计划清理过头**：DELETE 必须带 `plan_source='study_plan'`，否则会把题库练习的 10 天排期一起删掉。

## 1.6 平台页面怎么用它

- **生成计划**：页面聊天走 PLAN 分支；生成后 7 天 × 3 题写入 `user_study_plan`。
- **开启今日练习**：页面不调用本应用的 EXERCISE 分支，而是调用 **题库练习** 应用，把当天题目通过 `practice_*` 传进去；由平台后端按题记录完成，全部完成才标记当天。
- 本应用的 EXERCISE / QA 分支仍保留在 Dify 应用内，作为“直接在计划聊天里练习/提问”的备用能力。

---

# 二、题库练习

应用 ID：`<APP_ID>`
作用：10 天计划、抽今日题、四维批改、错题本；平台侧还负责“计划练习（指定当天题目）”和按题完成。

## 2.1 执行总图

```mermaid
flowchart TD
    A[start] --> B[聊天输入解析]
    B --> C{判断输入方式\n有没有文件?}
    C -- 有文件 --> D[文档提取] --> E[文件题目解析] --> F[题目来源聚合]
    C -- 无文件 --> G[SQL 读取错题本] --> F

    F --> H[10天排期]
    H --> I[学习计划写库SQL]
    I --> J[清理旧计划] --> K[写入学习计划]

    K --> L[SQL 抽取今日题目]
    L --> M[题库题目解析]
    M --> N[练习题目状态SQL]
    N --> O[SQL 保存题目状态]

    O --> P{是否已作答?}
    P -- 是 --> Q[读取缓存计划] --> R[缓存计划解析]
    P -- 否 --> S[LLM 10天笔记与练习题] --> T[计划缓存SQL] --> U[写入计划缓存]
    R --> V[计划文本聚合]
    U --> V

    V --> W[三栏表与笔记渲染]
    W --> X{是否已作答?}
    X -- 否 --> Y[未作答自测卡]
    X -- 是 --> Z[LLM 四维批改] --> AA[判错与入库载荷]
    AA --> AB{是否答错?}
    AB -- 是 --> AC[错题精确入库]
    AB -- 否 --> AD[答对跳过写库]

    Y --> AE[批改/自测卡聚合]
    Y --> AF[写库状态聚合]
    AC --> AE
    AC --> AF
    AD --> AE
    AD --> AF
    AE --> AG[两张表汇总]
    AF --> AG
    AG --> AH[直接回复]
```

## 2.2 节点清单

| 节点 ID | 类型 | 标题（与画布一致） | 一句话作用 |
|---|---|---|---|
| `start_9001` | start | 开始 · 无表单变量 | 接收 `user_id` 与可选的 `practice_*` |
| `parse_9002` | code | 代码 · 聊天输入解析 | 从聊天文本解析岗位/进度/错题/作答等 |
| `branch_input_9002b` | if-else | 判断输入方式 · 文件 / 数据库 | 有文件走文件，否则查库 |
| `doc_extract_9003f` | document-extractor | 文档提取 · 读取题目文件 | 提取上传文件文本 |
| `file_parse_9003g` | code | 代码 · 文件题目解析 | 把文件文本转成错题 JSON |
| `1796196476023` | tool | SQL · 读取错题本 | 合并读取两张错题表 |
| `agg_source_9003h` | variable-aggregator | 变量聚合器 · 题目来源 | 文件/数据库二选一 |
| `plan_9004` | code | 代码 · 10天排期 | 合并错题 + 生成 10 天排期 |
| `plan_sql_9020` | code | 代码 · 学习计划写库SQL | 生成 exam 排期的清理/写入 SQL |
| `1796202000001` | tool | 执行 · 清理旧学习计划 | 删除旧的 exam 排期 |
| `1796202000002` | tool | 执行 · 写入学习计划 | 写入新的 exam 排期 |
| `1796203000001` | tool | SQL · 抽取今日题目 | state → ia → interview 抽题 |
| `qbank_9021` | code | 代码 · 题库题目解析 | 解析抽题结果 / 指定题目覆盖 |
| `state_sql_9022` | code | 代码 · 练习题目状态SQL | 保存/清理当前练习状态 |
| `1796203000002` | tool | SQL · 保存题目状态 | 执行状态 SQL |
| `branch_plan_9029` | if-else | 条件分支 · 作答则读缓存计划 | 作答读缓存，未作答生成 |
| `plan_read_9030` | tool | SQL · 读取缓存计划 | 读 `user_exam_plan` |
| `plan_pack_9031` | code | 代码 · 缓存计划解析 | base64 解码计划文本 |
| `gen_9005` | llm | LLM · 10天笔记与练习题 | 生成 10 天笔记 JSON |
| `plan_save_9032` | code | 代码 · 计划缓存SQL | 计划 base64 + INSERT |
| `plan_save_tool_9033` | tool | SQL · 写入计划缓存 | 执行缓存写入 |
| `agg_plan_9034` | variable-aggregator | 变量聚合器 · 计划文本 | 生成/缓存二选一 |
| `render_9006` | code | 代码 · 三栏表与笔记渲染 | 修复 JSON、渲染笔记/表格/今日题 |
| `if_answered_9007` | if-else | 条件分支 · 是否已作答 | 决定自测卡或批改 |
| `selfcard_9009` | code | 代码 · 未作答自测卡 | 生成题目 + 参考答案的自测卡 |
| `grade_9008` | llm | LLM · 四维批改 | 按题目/答案/作答批改 |
| `judge_9010` | code | 代码 · 判错与入库载荷 | 清洗批改、判错、生成入库 SQL |
| `if_wrong_9011` | if-else | 条件分支 · 是否答错 | 答错入库/答对跳过 |
| `1796196652188` | tool | 执行 · 错题精确入库 | 执行判题节点生成的 INSERT |
| `skip_9013` | code | 代码 · 答对跳过写库 | 生成“回答正确”文案 |
| `agg_report_9014` | variable-aggregator | 变量聚合器 · 批改/自测卡 | 取实际执行的报告 |
| `agg_db_9015` | variable-aggregator | 变量聚合器 · 写库状态 | 取实际执行的写库状态 |
| `render_final_9016` | code | 代码 · 两张表汇总 | 组合笔记/表格/批改/错题本 |
| `answer_9017` | answer | 直接回复 · 题库练习交付 | 输出最终 Markdown |

## 2.3 逐节点讲解

### 输入解析

#### ① 开始 `start_9001`（start）
- **输入变量**：
  - `user_id`：必填，用户 ID；
  - `practice_question`、`practice_reference`、`practice_source`、`practice_qid`：可选，计划练习模式下由平台传入的“当天题目/参考答案/来源/题目 ID”。
- **作用**：把用户身份和计划练习的指定题目带进流程。
- **下游**：聊天输入解析。

#### ② 聊天输入解析 `parse_9002`（code）
- **输入**：`sys.query`。
- **做的事**：
  - `grab` 单行解析：目标岗位、学习进度、错题本、收藏内容；
  - `grab_tail` 多行解析：`用户作答：` 后面的内容可以跨多行，直到下一个标签；
  - 解析“第 N 天”；
  - 计算 `has_answer`（有没有作答）、`target_role_sql`（转义后的岗位名）、`error_book_json`（聊天里写的错题）；
  - 没有标签时，把整条输入当作用户作答。
- **输出**：`target_role`、`study_progress`、`error_book_json`、`user_answer`、`has_answer`、`collect_content`、`today_index`、`plan_days` 等。
- **下游**：判断输入方式。

#### ③ 判断输入方式 `branch_input_9002b`（if-else）
- **条件**：`sys.files` 不为空。
- **true**：文档提取 → 文件题目解析；
- **false**：SQL 读取错题本。
- **作用**：实现“有文件走文件、无文件走数据库”的两套题目/错题来源。

#### ④ 文档提取 `doc_extract_9003f`（document-extractor）
- **输入**：上传文件（pdf / docx / txt / md）。
- **输出**：文件文本 `text`。
- **下游**：文件题目解析。

#### ⑤ 文件题目解析 `file_parse_9003g`（code）
- **输入**：`doc_extract_9003f.text`。
- **输出**：`file_mistakes_json`（错题/题目 JSON）、`file_count`、`source_mode`。
- **作用**：把文件文本整理成与数据库错题一致的 JSON 结构，供后面的排期使用。

#### ⑥ SQL 读取错题本 `1796196476023`（tool）
- **SQL 逻辑**：
  ```sql
  SELECT question_title, user_answer, reference_answer FROM (
    SELECT question_title, user_answer, reference_answer, answer_time
    FROM user_exam_error WHERE user_id = {{#user_id#}}
    UNION ALL
    SELECT q.question_title, e.answer_text, q.standard_answer, e.answer_time
    FROM user_interview_error e
    JOIN interview_question q ON q.interview_qid = e.interview_qid
    WHERE e.user_id = {{#user_id#}}
  ) t
  ORDER BY answer_time DESC
  LIMIT 20;
  ```
- **作用**：把 `user_exam_error`（ia 题库错题）和 `user_interview_error`（interview 题库错题）合并读取，作为“错题本”输入。
- **下游**：题目来源聚合。

#### ⑦ 题目来源聚合 `agg_source_9003h`（variable-aggregator）
- **变量**：`file_parse_9003g.file_mistakes_json`、`1796196476023.text`。
- **作用**：文件/数据库两条互斥路径二选一。
- **下游**：10 天排期。

### 排期与计划写库

#### ⑧ 10天排期 `plan_9004`（code）
- **输入**：学习进度、聊天里的错题 JSON、题目来源聚合结果、今天第几天、计划天数（10）。
- **做的事**：
  - 解析本地错题 + 数据库错题，按题目标题去重、按错次排序；
  - 生成 10 天排期：前几天优先复习错题，后面按难度递进；
  - 输出今天的重点、`today_index`、`schedule_json`、合并后的错题 JSON。
- **下游**：学习计划写库SQL。

#### ⑨ 学习计划写库SQL `plan_sql_9020`（code）
- **输入**：`user_id`、目标岗位、10 天排期 JSON。
- **输出**：`del_sql`（删除旧 exam 排期）、`ins_sql`（插入新排期）、`row_count`。
- **关键点**：只操作 `plan_source='exam'` 的行；不会动 7 天的 `study_plan` 计划。
- **下游**：清理旧学习计划。

#### ⑩ 执行 · 清理旧学习计划 `1796202000001`（tool）
- **输入**：`plan_sql_9020.del_sql`。
- **作用**：删除该用户该岗位旧的 exam 10 天排期。

#### ⑪ 执行 · 写入学习计划 `1796202000002`（tool）
- **输入**：`plan_sql_9020.ins_sql`。
- **作用**：写入新的 10 天排期（`plan_source='exam'`）。

### 抽题与状态

#### ⑫ SQL · 抽取今日题目 `1796203000001`（tool）
- **SQL 逻辑**（优先级从高到低）：
  1. `user_exam_state`：当前练习题（跨轮次一致）；作答轮或目标岗位匹配时优先；
  2. `ia_question`：按 `job_ability` 取该岗位题库（3400 题）；
  3. `interview_question`：兜底随机题。
- **作用**：选中一道“今日题”，把题目/参考答案/来源/ID 交给解析节点。
- **下游**：题库题目解析。

#### ⑬ 题库题目解析 `qbank_9021`（code）
- **输入**：抽题工具的 `json`/`text`，以及 `start_9001` 的 `practice_question/reference/source/qid`。
- **做的事**：
  - **指定题目优先**：如果 `practice_question` 有值（计划练习模式），直接返回这题，跳过抽题；
  - 否则解析工具结果：取第一行，输出 `has_qbank / from_state / source / qid / question / reference / question_type / difficulty`；
  - 对 ia 题的采分点 JSON 做美化（每点一行 `- ...`）。
- **下游**：练习题目状态SQL。

#### ⑭ 练习题目状态SQL `state_sql_9022`（code）
- **输入**：用户、岗位、`has_answer`、`from_state`、题目信息。
- **输出**：`state_sql`。
- **规则**：
  - 本轮有作答 → `DELETE FROM user_exam_state WHERE user_id = ...`（作答后清理当前题，下一轮换新题）；
  - `from_state=yes`（当前题来自 state）→ `SELECT 1`（不重复保存）；
  - 新题 → `INSERT ... ON DUPLICATE KEY UPDATE` 保存当前题。
- **注意**：文本字段要做冒号/引号转义；qid 为 0 时跳过。

#### ⑮ SQL · 保存题目状态 `1796203000002`（tool）
- **输入**：`state_sql_9022.state_sql`。
- **作用**：执行保存/清理。

### 计划缓存

#### ⑯ 条件分支 · 作答则读缓存计划 `branch_plan_9029`（if-else）
- **条件**：`parse_9002.has_answer == 'yes'`。
- **true**：读取缓存计划（作答轮跳过整份计划生成）；
- **false**：生成新计划。

#### ⑰ SQL · 读取缓存计划 `plan_read_9030`（tool）
- **SQL**：`SELECT plan_json FROM user_exam_plan WHERE user_id = {{#user_id#}} LIMIT 1;`
- **下游**：缓存计划解析。

#### ⑱ 缓存计划解析 `plan_pack_9031`（code）
- **输入**：读取结果的 `json`/`text`。
- **作用**：从结果中取出 `plan_json`，按 base64 解码回原始计划 JSON 文本。
- **下游**：计划文本聚合。

#### ⑲ LLM · 10天笔记与练习题 `gen_9005`（llm）
- **输入**：目标岗位、学习进度、10 天排期、错题清单、今天的题库题目/采分点。
- **输出**：10 天笔记 JSON。
- **提示词要点**：
  - 每天 study_note 控制在 120 字以内，四小节各一句；
  - 不要输出思考过程，不要 `<think>`；
  - 必须输出完整合法 JSON，以 `]}` 结尾。
- **注意**：模型仍可能漏 `]`，所以渲染节点会做修复/打捞。
- **下游**：计划缓存SQL。

#### ⑳ 计划缓存SQL `plan_save_9032`（code）
- **输入**：`gen_9005.text`、`user_id`。
- **作用**：把计划原文做 base64，生成 `INSERT INTO user_exam_plan ... ON DUPLICATE KEY UPDATE`。
- **为什么 base64**：计划 JSON 里有大量 `"day":1` 这样的冒号，会被 SQLAlchemy 当绑定参数；base64 只含字母数字和 `+/=`，最稳。

#### ㉑ SQL · 写入计划缓存 `plan_save_tool_9033`（tool）
- **输入**：`plan_save_9032.save_sql`。
- **作用**：执行缓存写入。

#### ㉒ 计划文本聚合 `agg_plan_9034`（variable-aggregator）
- **变量**：`gen_9005.text`、`plan_pack_9031.plan_text`。
- **作用**：新生成 vs 缓存二选一。
- **下游**：三栏表与笔记渲染。

### 渲染

#### ㉓ 三栏表与笔记渲染 `render_9006`（code）
- **输入**：聚合后的计划文本、用户作答、收藏、今天第几天、题库题目/答案/来源/类型/难度。
- **做的事**：
  - 剥离 `<think>`；
  - JSON 解析失败时：补 `]}`、从文本中逐个对象打捞；
  - 生成 10 天笔记 Markdown；
  - 生成三栏表：用户作答 / 参考答案 / 收藏内容；
  - **今日题优先用题库**：如果 `qbank_has=yes`，`today_question/today_reference` 用题库题，而不是 LLM 计划里的题；
  - 输出 `day_count`、`notes_md`、`table`、`today_question`、`today_reference`、`today_favorite`。
- **下游**：是否已作答。

### 作答与批改

#### ㉔ 条件分支 · 是否已作答 `if_answered_9007`（if-else）
- **条件**：`parse_9002.has_answer == 'yes'`。
- **false**：未作答自测卡；**true**：四维批改。

#### ㉕ 未作答自测卡 `selfcard_9009`（code）
- **输入**：今日题目、参考答案、收藏话术。
- **输出**：自测卡文本 `text`；`db_state="未作答，未写入错题本"`。
- **作用**：用户还没作答时，先展示题目 + 参考答案，提示作答。

#### ㉖ LLM · 四维批改 `grade_9008`（llm）
- **输入**：目标岗位、题目、参考答案/采分点、用户作答。
- **输出**：固定格式的批改文本：
  - 判定：正确/错误
  - 总分、四维评分（准确性/完整性/表达力/岗位匹配）
  - 错因分析、亮点、不足、优化答案、收藏建议。
- **注意**：这个模型也可能输出 `<think>`，后续 judge 节点会剥离。

#### ㉗ 判错与入库载荷 `judge_9010`（code，关键）
- **输入**：批改文本、题目、参考答案、用户作答、岗位、今天第几天、题库 qid/source、用户 ID。
- **做的事**：
  - `_strip_think` 清洗批改文本，得到干净的 `report`；
  - 判断 `is_wrong`（是否包含“判定:错误”）；
  - 提取错因；
  - 生成错题入库 SQL：
    - `source in (ia, qb, plan)` → `INSERT INTO user_exam_error(...)`；
    - `source == iq` → `INSERT INTO user_interview_error(...) WHERE EXISTS (interview_question...)`；
    - 答对 → `SELECT 1`；
  - 对所有文本做 SQL 转义（引号/反斜杠/冒号）；
  - 输出 `insert_sql`、`report`、`is_wrong`、`qid_sql`、`qsource` 等。
- **下游**：是否答错。

#### ㉘ 条件分支 · 是否答错 `if_wrong_9011`（if-else）
- **条件**：`judge_9010.is_wrong == 'yes'`。
- **true**：错题精确入库；**false**：答对跳过写库。

#### ㉙ 执行 · 错题精确入库 `1796196652188`（tool）
- **输入**：`judge_9010.insert_sql`。
- **作用**：执行错题 INSERT（按 qid 精确写库）。

#### ㉚ 答对跳过写库 `skip_9013`（code）
- **输出**：`回答正确，未写入错题本。\n- 题目：...`。

### 汇总

#### ㉛ 批改/自测卡聚合 `agg_report_9014`（variable-aggregator）
- **变量**：`judge_9010.report`、`selfcard_9009.text`。
- **作用**：作答路径取批改报告，未作答路径取自测卡。

#### ㉜ 写库状态聚合 `agg_db_9015`（variable-aggregator）
- **变量**：`skip_9013.text`、`selfcard_9009.db_state`、`1796196652188.text`。
- **作用**：答对/未作答/错题入库三条互斥路径取实际执行的写库状态。

#### ㉝ 两张表汇总 `render_final_9016`（code）
- **输入**：笔记、三栏表、错题本数据、批改/自测卡、写库状态、是否答错、当前题/作答/参考答案、是否有作答。
- **做的事**：
  - 解析错题本数据，生成“题目 / 用户作答 / 参考答案”表；
  - 如果本次答错，把本次错题置顶；
  - **作答轮只输出**：## 作答批改 + ## 错题本 + ## 数据库回写（不重复 10 天计划）；
  - **未作答轮输出**：## 10天每日一问 + 笔记 + 三栏表 + 自测卡/批改 + 错题本 + 回写；
  - 把“Query executed successfully. Affected rows: 1”这类原始 SQL 回执清洗成“已写入错题本（1 条）”等。
- **下游**：直接回复。

#### ㉞ 直接回复 `answer_9017`（answer）
- **输出**：`{{#render_final_9016.final#}}`。

## 2.4 关键变量与表

| 变量/表 | 说明 |
|---|---|
| `user_exam_state` | 当前题（跨轮次一致），作答后删除 |
| `user_exam_plan` | 10 天计划缓存（base64） |
| `user_exam_error` | ia/qb/plan 来源错题 |
| `user_interview_error` | interview 来源错题 |
| `user_study_plan` | 10 天排期（`plan_source='exam'`）与 7 天计划（`plan_source='study_plan'`） |
| `ia_question` | 3400 题、657 知识点 |
| `interview_question` | 712 题 |
| `practice_*` start 变量 | 计划练习模式传入的指定题目/答案/来源/ID |

## 2.5 常见坑

1. **`<think>` 污染**：LLM 输出开头有 `<think>`，JSON 解析会失败；两个 LLM 节点都设了 `enable_thinking=false`，代码里仍然会再剥离。
2. **JSON 漏结尾**：`render_9006` 会补 `]}`、逐个对象打捞；不要只依赖模型。
3. **SQL 冒号/百分号**：`"day":1` 会被 SQLAlchemy 当绑定参数；动态 SQL 用 `_esc` 转义，计划缓存用 base64。
4. **题目来源冲突**：`user_exam_state` → `ia_question` → `interview_question` 是优先级；计划练习模式下 `practice_question` 会直接覆盖抽题。
5. **错题 FK**：`user_interview_error.interview_qid` 有外键到 `interview_question`；iq 来源的题必须存在；ia/qb/plan 来源写 `user_exam_error`（无外键），qid 可以为 0。
6. **计划和排期互相覆盖**：所有 `user_study_plan` 的删除/写入都必须带 `plan_source`，exam 与 study_plan 分开。
7. **完成状态不在这个 Chatflow 里**：这个应用只负责“一题一判”；平台侧（`study_plan.py` + 前端）负责按题记录 `completed_questions`，全部题完成才标记当天。计划练习是“每道题调用一次这个 Chatflow”。

## 2.6 平台计划练习模式怎么走

```
制定学习计划页
  → 某天「开启今日练习」
  → GET /api/study-plan/days/{id}/practice（返回当天 3 题）
  → 前端逐题展示
  → 每题 POST /api/exam/chat：
       query: 目标岗位 + 第N天 + 用户作答
       practice_question / practice_reference / practice_source / practice_qid
  → 本 Chatflow：qbank 用 practice_* 覆盖抽题 → 批改 → judge 生成错题 SQL
  → 前端 POST /api/study-plan/days/{id}/complete {question_seq}
  → 后端把该题加入 completed_questions
  → 3 题全部完成 → is_completed=1
```

所以：

- **制定学习计划** 负责“每天 3 题”的计划与题目清单；
- **题库练习** 负责“一道题”的批改与错题；
- **平台后端/前端** 负责把“一道题”串成“一天 3 题”，并判断当天是否完成。

---

# 三、两个流程怎么配合（一张总图）

```mermaid
flowchart LR
    A[推荐岗位] --> B[制定学习计划 Chatflow]
    B -->|7天 × 3题| C[user_study_plan\npractice_questions]
    C --> D[平台：某天开启今日练习]
    D --> E[题库练习 Chatflow\npractice_* 指定题]
    E -->|批改/判错| F[user_exam_error\nuser_interview_error]
    E -->|单题完成| G[completed_questions]
    G --> H{当天3题都完成?}
    H -- 否 --> D
    H -- 是 --> I[is_completed=1\n当天学习计划完成]
```

---

# 四、调试建议

1. **先看运行历史**：Dify 应用 → 运行历史 → 点一次运行 → 每个节点都有输入/输出/耗时/错误。
2. **看到输出开头是 `<think>`**：确认对应 LLM 节点 `completion_params.enable_thinking=false`；如果还有，代码节点必须剥离。
3. **看到 JSON 解析失败**：检查 LLM 输出末尾是否缺 `]`；`render_9006` / `judge_9010` 里已有修复和打捞逻辑。
4. **看到 SQL 语法/绑定参数错误**：检查动态文本里的 `:` 是否转义、计划 JSON 是否用 base64、UNION 是否需要 `CONVERT COLLATE`。
5. **看到 400 参数错误**：检查 start 节点必填项、Service API inputs 是否齐全；`ability_id` / `practice_qid` 等前端可能传数字，后端已做 `str | int` 兼容。
6. **看到题目不对/只有一题**：检查计划生成的 `practice_questions` 是否有 3 条；检查 qbank 是否被 `practice_question` 覆盖；检查素材 `LIMIT 30` 和代码 `_pick`。

---

# 五、节点 ID 速查

## 制定学习计划

`1796098052345` 开始 → `1796202479484` 分类器 → `1796194003587` 方向列表 / `17962000827390` 方向列表(1) → `1796200203979` 参数提取器 → `1796200406868` 分支2 → `1796112850440` 判断意图 → `1796112899641` 分支 → `1796108300264` 意图确认 → `1796098511628` 题库素材 → `1796108621769` 每日清单 → `1796108909289` 代码执行 → `study_del_1796203000010` 清理旧计划 → `1796182928062` 写库 → `1796109377619` 输出课表 → `1796115302553` 聚合 → `1796114597097` 回复。

## 题库练习

`start_9001` 开始 → `parse_9002` 解析 → `branch_input_9002b` 文件/数据库 → `doc_extract_9003f` / `1796196476023` → `agg_source_9003h` → `plan_9004` 排期 → `plan_sql_9020` → `1796202000001` / `1796202000002` → `1796203000001` 抽题 → `qbank_9021` 解析 → `state_sql_9022` → `1796203000002` 状态 → `branch_plan_9029` → `plan_read_9030`/`plan_pack_9031` 或 `gen_9005`/`plan_save_9032`/`plan_save_tool_9033` → `agg_plan_9034` → `render_9006` → `if_answered_9007` → `selfcard_9009` 或 `grade_9008`/`judge_9010`/`if_wrong_9011`/`1796196652188`/`skip_9013` → `agg_report_9014`/`agg_db_9015` → `render_final_9016` → `answer_9017`。

---

> 打开 Dify 画布，按节点 ID 对照本文，就能知道每个节点为什么存在、输入从哪来、输出到哪去。
