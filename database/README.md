# 数据库说明

## 文件

| 文件 | 说明 |
|---|---|
| `full_dump.sql` | 完整数据库：表结构 + 全部演示数据（19 张表） |

> 演示上传图片在 `backend/uploads/`，与数据库中的 `image_path` 对应。

## 导入

```bash
mysql -uroot -p < database/full_dump.sql
```

dump 内含 `CREATE DATABASE job_parser` 与 `USE job_parser`，默认库名为 `job_parser`。

## 演示账号

| 账号 | 密码 |
|---|---|
| `admin` | `123456` |
| `demo` | `123456` |

## 主要数据表

| 表 | 说明 |
|---|---|
| `users` | 平台用户 |
| `job_records` | 岗位解析记录 |
| `job` / `ability` / `job_ability` | 岗位目录与能力映射 |
| `user_ability` | 用户能力 |
| `recommend_target` | 推荐方向 |
| `user_study_plan` | 7 天学习计划 + 每日题目完成状态 |
| `user_exam_state` / `user_exam_plan` / `user_exam_error` | 题库练习状态、计划缓存、错题 |
| `user_interview_error` | 模拟面试错题 |
| `ia_skill_map` / `ia_knowledge_point` / `ia_question` / `ia_practice_record` | 面试题库与练习记录 |
| `question_bank` / `interview_question` / `interview_q_ability` | 题库素材 |

## 注意

- 演示数据中的简历、岗位、题库仅用于功能演示；
- 生产环境请替换为自有数据；
- 重新导入 dump 会覆盖现有表，请先备份；
- 数据库账号建议使用专用用户，不要用 root；
- 详见 [部署指南](../docs/部署指南.md) 与 [注意事项](../docs/注意事项.md)。
