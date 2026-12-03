# Dify 工作流资源说明

## 目录

```text
dify/
├─ workflows/        # 12 个主应用（平台运行链路）
├─ extras/           # 3 个附加应用（可选，不在主链路）
├─ knowledge-base/   # 「简历写作指南」知识库素材
└─ README.md
```

## 已验证环境

- Dify `1.14.0`
- DSL `0.6.0`
- 插件：
  - `langgenius/tongyi` `0.2.31`
  - `hjlarry/database` `0.0.6`
  - `junjiem/db_query` `0.0.11`

## 导入顺序

1. 在 Dify → 工作室 → 创建应用 → 导入 DSL，依次导入 `workflows/` 下 12 个文件；
2. 每个应用导入后点击 **发布**；
3. 导入 `extras/`（可选）；
4. 创建知识库并上传 `knowledge-base/` 文件；
5. 修改数据库/知识库/模型配置；
6. 为每个应用生成 API Key，填入 `backend/.env`。

## 主应用

| 文件 | 应用 | 类型 | `.env` 变量 |
|---|---|---|---|
| `01_能力画像_初次选岗.yml` | 初次选岗 | Workflow | `DIFY_PICK_KEY` |
| `02_能力画像_能力分析.yml` | 能力分析 | Workflow | `DIFY_ABILITY_KEY` |
| `03_能力画像_简历分析.yml` | 简历分析 | Workflow | `DIFY_RESUME_KEY` |
| `04_能力画像_补足推荐.yml` | 补足推荐 | Workflow | `DIFY_RECOMMEND_KEY` |
| `05_岗位解析_岗位记录管理-Dify直连库.yml` | 岗位记录管理 | Workflow | `DIFY_CRUD_APP_KEY` |
| `06_岗位解析_岗位截图解析-API版.yml` | 岗位截图解析 | Workflow | `DIFY_APP_KEY` |
| `07_简历_简历生成与优化.yml` | 简历生成与优化 | Chatflow | `DIFY_RESUME_GEN_APP_KEY` |
| `08_学习计划_制定学习计划.yml` | 制定学习计划 | Chatflow | `DIFY_STUDY_PLAN_APP_KEY` |
| `09_题库练习_题库练习.yml` | 题库练习 | Chatflow | `DIFY_EXAM_APP_KEY` |
| `10_模拟面试_模拟面试-开场.yml` | 模拟面试-开场 | Workflow | `DIFY_REVIEW_OPEN_KEY` |
| `11_模拟面试_模拟面试-出题.yml` | 模拟面试-出题 | Workflow | `DIFY_REVIEW_QUESTION_KEY` |
| `12_模拟面试_模拟面试-判分.yml` | 模拟面试-判分 | Workflow | `DIFY_REVIEW_GRADE_KEY` |

## 附加应用（`extras/`）

| 文件 | 应用 | 说明 |
|---|---|---|
| `01_岗位截图解析助手_岗位截图解析助手.yml` | 岗位截图解析助手 | 旧版 Chatflow，平台未使用 |
| `02_岗位截图解析助手_岗位截图解析助手（副本）.yml` | 岗位截图解析助手（副本） | 同名副本 |
| `03_岗位能力分析_面试综合助手 · 岗位能力分析.yml` | 岗位能力分析 Agent | 无 workflow 图；如使用需配置自定义工具服务地址 |

## 导入后必须修改

### 1. 数据库工具节点

#### `junjiem/db_query`

修改：`db_host`、`db_port`、`db_username`、`db_password`、`db_name`、`db_type`。

涉及：

- 补足推荐：查覆盖率、查能力数
- 简历生成与优化：SQL查询、SQL查询 (1)
- 制定学习计划：拉取题库素材、SQL查询、方向列表查询、方向列表查询 (1)
- 模拟面试-开场：查技能映射
- 模拟面试-出题：查知识点状态
- 模拟面试-判分：取题目与得分点

#### `hjlarry/database`

设置插件默认凭据，或修改节点 `db_uri`：

```text
mysql+pymysql://<YOUR_DB_USER>:<YOUR_DB_PASSWORD>@<YOUR_MYSQL_HOST>:3306/job_parser
```

涉及：

- 初次选岗：清理旧选岗、写入选岗
- 能力分析：写入能力
- 简历分析：写入能力
- 补足推荐：清理旧推荐、写入推荐
- 岗位记录管理：执行INSERT/SELECT/DELETE/UPDATE
- 制定学习计划：SQL Execute、清理旧计划
- 题库练习：读取错题本、错题入库、学习计划读写、抽题、状态读写、计划缓存
- 模拟面试-判分：写作答记录

### 2. 知识库

创建知识库 `简历写作指南`，上传 `knowledge-base/` 下全部文件；  
打开「简历生成与优化」，把 `知识检索 2` 和 `简历知识索引` 重新绑定到该知识库。

> 应用中的「知识库文本整理」代码节点会把检索结果转成纯文本，避免附件触发 `Invalid upload file`。

### 3. 模型

检查并替换不可用的模型名：

- `qwen3.8-flash`
- `qwen3.8-max`
- `qwen3-vl-plus`
- `qwen-plus`
- `qwen4-max`
- `qwen3-vl-rerank`

### 4. API Key

在 Dify 应用 → 访问 API 中生成 Key，填入 `backend/.env`。

## 发布要求

- 所有 Workflow / Chatflow 导入后必须点击「发布」；
- 修改配置后也要重新发布；
- 平台通过 Service API 读取已发布版本。

## 安全

- 本目录 DSL 已把数据库凭据替换为占位符；
- 不要把你填写了真实凭据的 DSL 提交回仓库；
- 示例简历/知识库素材仅用于演示。
