# FAQ 常见问题

## 启动与登录

### Q1：访问 `http://127.0.0.1:8001` 打不开？

1. 确认后端已启动：终端应显示 `Uvicorn running on http://0.0.0.0:8001`；
2. 检查端口是否被占用：
   - Windows：`netstat -ano | findstr :8001`
   - Linux/macOS：`lsof -i :8001`
3. 确认使用 `http://` 而不是 `https://`；
4. 确认不是浏览器代理/VPN 导致 localhost 访问异常。

### Q2：登录提示用户名或密码错误？

演示账号为：

- `admin / 123456`
- `demo / 123456`

如果数据库是从别处导入的，账号可能不同；可以检查 `users` 表，或使用 `scripts/reset_password.py` 重置密码。

### Q3：登录后接口 401？

- 确认 `.env` 的 `SECRET_KEY` 没有在运行中被改变；
- 清除浏览器 Cookie 后重新登录；
- 确认后端启动时加载的是正确的 `.env`（`backend/.env`）。

---

## Dify 相关

### Q4：报 `Invalid upload file`？

本项目已经通过「知识库文本整理」代码节点规避该问题。如果仍然出现：

1. 确认导入的是本仓库 `dify/workflows/07_简历_简历生成与优化.yml`，而不是旧版本；
2. 确认应用已**发布**；
3. 确认知识库检索节点已绑定到你的数据集；
4. 如果手动修改过知识库节点，保留代码节点，不要把它删掉。

### Q5：报 `Unstructured API URL is not configured for DOC file processing`？

上传了旧版 `.doc`。请在 Word/WPS 中另存为 `.docx` 后重新上传。

### Q6：Dify 调用返回 401 / 应用不存在？

- 确认 `.env` 中的 API Key 与应用一一对应；
- 确认应用已发布；
- 确认 `DIFY_BASE_URL` 正确，且带 `/v1`；
- 如果重新导入过工作流，需要重新生成 API Key。

### Q7：模型不存在 / 模型不可用？

DSL 默认使用：

- `qwen3.8-flash`
- `qwen3.8-max`
- `qwen3-vl-plus`
- `qwen-plus`
- `qwen4-max`
- `qwen3-vl-rerank`

请在你的通义千问插件中确认这些模型可用；否则在对应 LLM/知识检索节点中替换为可用模型，并重新发布。

### Q8：知识库检索为空？

1. 确认已创建知识库并上传 `dify/knowledge-base/` 下的文件；
2. 等待索引完成；
3. 打开「简历生成与优化」，重新选择两个知识检索节点的数据集；
4. 保存并重新发布。

### Q9：数据库插件连接失败？

Dify 的数据库插件在容器内运行，不能直接使用 `127.0.0.1` 访问宿主机 MySQL：

- Windows/Mac Docker Desktop：`host.docker.internal`
- Linux：宿主机内网 IP 或 `172.17.0.1`
- Docker Compose：MySQL 服务名

同时确认 MySQL 用户允许从对应网段登录。

---

## 数据库

### Q10：导入 `full_dump.sql` 报错？

- 确认 MySQL 8.0，字符集 `utf8mb4`；
- 如果 dump 中的 `CREATE DATABASE` 与已有库冲突，可以先备份/删除旧库，或手动创建库后只导入表；
- 检查是否有 `DEFINER` 权限问题（dump 默认不带存储过程）。

### Q11：后端报 `Access denied for user`？

检查 `backend/.env` 的 `DB_USER` / `DB_PASSWORD`，以及 MySQL 用户授权：

```sql
CREATE USER 'job_parser'@'%' IDENTIFIED BY '你的密码';
GRANT ALL PRIVILEGES ON job_parser.* TO 'job_parser'@'%';
FLUSH PRIVILEGES;
```

### Q12：岗位详情图片打不开？

数据库中的 `image_path` 指向 `backend/uploads/{user_id}/...`。请确认：

- `UPLOAD_DIR=uploads`；
- `backend/uploads/` 目录存在且包含演示图片；
- 如果从 Git 克隆后图片缺失，请从 Release 资源包中获取完整 `backend/uploads/`。

---

## 简历模块

### Q13：上传简历后提示「旧版 .doc 文件无法解析」？

这是预期行为。请另存为 `.docx` 后上传，或改用 PDF/txt/md。

### Q14：简历优化结果缺少内容？

- 确认填写了「目标岗位」；
- 确认知识库已索引完成；
- 确认工作流中的「知识库文本整理」代码节点存在；
- 确认 Dify 应用已发布。

### Q15：为什么简历优化要求必须填目标岗位？

优化需要目标岗位作为方向；没有岗位时，岗位分析和定向优化会退化为泛化建议。前端会拦截未填写目标岗位的上传优化请求。

---

## 其它

### Q16：如何重置演示账号密码？

使用仓库自带脚本（需要后端依赖）：

```bash
cd backend
python ../scripts/reset_password.py admin 新密码
```

### Q17：如何重新开始演示数据？

重新导入 `database/full_dump.sql` 会覆盖当前 `job_parser` 库中的表。请先备份自己的数据。

### Q18：能否用于生产？

可以，但请至少完成：

- 修改默认密码和 `SECRET_KEY`；
- 使用专用数据库账号；
- 配置 HTTPS 反向代理；
- 替换演示数据/示例简历；
- 限制 Dify 控制台访问；
- 做好数据库和上传目录备份。
