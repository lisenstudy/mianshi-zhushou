"""生成简历与优化：代理 Dify Chatflow（Service API /v1/chat-messages）

- 文件上传：/v1/files/upload（需带 user 字段）
- 对话：/v1/chat-messages（streaming）
- 不再依赖 Dify 控制台账号密码
"""
import json
from typing import List

import httpx
from fastapi import APIRouter, Depends, File, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from ..config import settings
from ..deps import get_current_user
from ..models import User
from ..utils import ApiError, ok

router = APIRouter(prefix="/api/resume-gen", tags=["生成简历与优化"])

MAX_SIZE = 15 * 1024 * 1024  # 15MB
ALLOWED_EXTS = {".pdf", ".docx", ".txt", ".md"}


def _check_settings():
    if not settings.DIFY_BASE_URL or not settings.DIFY_RESUME_GEN_APP_KEY:
        raise ApiError(503, "简历生成应用未配置：请检查 backend/.env 的 DIFY_BASE_URL / DIFY_RESUME_GEN_APP_KEY")


# ---------- 文件上传 ----------
@router.post("/upload")
async def upload(
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
):
    filename = file.filename or "resume"
    import os as _os
    ext = _os.path.splitext(filename)[1].lower()
    if ext == ".doc":
        raise ApiError(400, "旧版 .doc 文件无法解析，请在 Word/WPS 中另存为 .docx 后上传")
    if ext not in ALLOWED_EXTS:
        raise ApiError(400, "仅支持 PDF / Word(.docx) / txt / md 文件")
    content = await file.read()
    if not content:
        raise ApiError(400, "文件为空")
    if len(content) > MAX_SIZE:
        raise ApiError(400, "文件超过 15MB")

    _check_settings()
    try:
        async with httpx.AsyncClient(
            base_url=settings.DIFY_BASE_URL,
            timeout=httpx.Timeout(120.0, connect=10.0),
        ) as client:
            r = await client.post(
                "/files/upload",
                headers={"Authorization": f"Bearer {settings.DIFY_RESUME_GEN_APP_KEY}"},
                files={"file": (filename, content, file.content_type or "application/octet-stream")},
                data={"user": str(user.id)},
            )
    except httpx.HTTPError:
        raise ApiError(502, "无法连接 Dify，请检查 DIFY_BASE_URL")

    if r.status_code not in (200, 201):
        raise ApiError(502, f"文件上传失败（{r.status_code}）：{r.text[:200]}")
    d = r.json()
    return ok({"file_id": d.get("id"), "name": d.get("name") or filename, "size": d.get("size")})


# ---------- 对话（SSE 流式代理） ----------
class ChatIn(BaseModel):
    query: str
    conversation_id: str = ""
    file_ids: List[str] = []


@router.post("/chat")
async def chat(body: ChatIn, user: User = Depends(get_current_user)):
    query = (body.query or "").strip()
    if not query:
        raise ApiError(400, "请输入内容")
    if len(query) > 10000:
        raise ApiError(400, "内容过长（最多 10000 字）")

    _check_settings()
    payload = {
        "inputs": {},
        "query": query,
        "response_mode": "streaming",
        "user": str(user.id),
        "conversation_id": body.conversation_id or "",
    }
    if body.file_ids:
        payload["files"] = [
            {"type": "document", "transfer_method": "local_file", "upload_file_id": fid}
            for fid in body.file_ids
        ]

    async def stream():
        try:
            async with httpx.AsyncClient(
                base_url=settings.DIFY_BASE_URL,
                timeout=httpx.Timeout(600.0, connect=10.0),
            ) as client:
                req = client.build_request(
                    "POST",
                    "/chat-messages",
                    headers={"Authorization": f"Bearer {settings.DIFY_RESUME_GEN_APP_KEY}"},
                    json=payload,
                )
                resp = await client.send(req, stream=True)
                if resp.status_code != 200:
                    err = (await resp.aread()).decode("utf-8", "ignore")[:300]
                    await resp.aclose()
                    yield ("data: " + json.dumps({"event": "error", "message": err}, ensure_ascii=False) + "\n\n").encode("utf-8")
                    return
                async for chunk in resp.aiter_raw():
                    yield chunk
        except httpx.HTTPError as exc:
            yield ("data: " + json.dumps({"event": "error", "message": f"无法连接 Dify：{exc}"}, ensure_ascii=False) + "\n\n").encode("utf-8")

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
