"""题库练习：代理 Dify Chatflow（Service API /v1/chat-messages）

- 10 天学习计划 + 今日题库抽题 + 四维批改 + 错题本
- Dify 侧通过 inputs.user_id 识别用户，题目状态与错题均按用户隔离
"""
import json
import os
from typing import List

import httpx
from fastapi import APIRouter, Depends, File, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from ..config import settings
from ..deps import get_current_user
from ..models import User
from ..utils import ApiError, ok

router = APIRouter(prefix="/api/exam", tags=["题库练习"])

MAX_SIZE = 15 * 1024 * 1024
ALLOWED_EXTS = {".txt", ".md", ".pdf", ".docx"}


class ChatIn(BaseModel):
    query: str
    conversation_id: str = ""
    file_ids: List[str] = []
    # 计划练习：由「制定学习计划」传入指定题目/答案
    practice_question: str = ""
    practice_reference: str = ""
    practice_source: str = ""
    practice_qid: str | int = ""


def _sse(obj: dict) -> bytes:
    return ("data: " + json.dumps(obj, ensure_ascii=False) + "\n\n").encode("utf-8")


@router.post("/upload")
async def upload(
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
):
    filename = file.filename or "questions"
    ext = os.path.splitext(filename)[1].lower()
    if ext not in ALLOWED_EXTS:
        raise ApiError(400, "仅支持 txt / md / pdf / docx 文件")
    content = await file.read()
    if not content:
        raise ApiError(400, "文件为空")
    if len(content) > MAX_SIZE:
        raise ApiError(400, "文件超过 15MB")
    if not settings.DIFY_BASE_URL or not settings.DIFY_EXAM_APP_KEY:
        raise ApiError(503, "题库练习未配置：请检查 backend/.env 的 DIFY_EXAM_APP_KEY")

    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            r = await client.post(
                f"{settings.DIFY_BASE_URL}/files/upload",
                headers={"Authorization": f"Bearer {settings.DIFY_EXAM_APP_KEY}"},
                files={"file": (filename, content, file.content_type or "application/octet-stream")},
                data={"user": str(user.id)},
            )
    except httpx.HTTPError:
        raise ApiError(502, "上传到 Dify 失败")
    if r.status_code not in (200, 201):
        raise ApiError(502, f"文件上传失败（{r.status_code}）：{r.text[:200]}")
    d = r.json()
    return ok({"file_id": d.get("id"), "name": d.get("name") or filename, "size": d.get("size")})


@router.post("/chat")
async def chat(body: ChatIn, user: User = Depends(get_current_user)):
    query = (body.query or "").strip()
    if not query:
        raise ApiError(400, "请输入内容")
    if len(query) > 6000:
        raise ApiError(400, "内容过长（最多 6000 字）")
    if not settings.DIFY_BASE_URL or not settings.DIFY_EXAM_APP_KEY:
        raise ApiError(503, "题库练习未配置：请检查 backend/.env 的 DIFY_EXAM_APP_KEY")

    inputs = {"user_id": str(user.id)}
    if (body.practice_question or "").strip():
        inputs.update({
            "practice_question": body.practice_question.strip()[:2000],
            "practice_reference": (body.practice_reference or "").strip()[:4000],
            "practice_source": (body.practice_source or "plan").strip()[:10],
            "practice_qid": str(body.practice_qid or "").strip()[:20],
        })

    payload = {
        "inputs": inputs,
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
            async with httpx.AsyncClient(timeout=httpx.Timeout(600.0, connect=10.0)) as client:
                req = client.build_request(
                    "POST",
                    f"{settings.DIFY_BASE_URL}/chat-messages",
                    headers={"Authorization": f"Bearer {settings.DIFY_EXAM_APP_KEY}"},
                    json=payload,
                )
                resp = await client.send(req, stream=True)
                if resp.status_code != 200:
                    err = (await resp.aread()).decode("utf-8", "ignore")[:300]
                    await resp.aclose()
                    yield _sse({"event": "error", "message": err})
                    return
                async for chunk in resp.aiter_bytes():
                    yield chunk
        except httpx.HTTPError as exc:
            yield _sse({"event": "error", "message": f"无法连接 Dify：{exc}"})

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
