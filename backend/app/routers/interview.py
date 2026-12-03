"""能力画像：简历/描述解析能力 + 目标岗位 + 推荐就业方向

数据表（job_parser 库）：job / ability / job_ability / user_ability / recommend_target
依赖 Dify 4 个工作流：初次选岗、能力分析、简历分析、补足推荐
"""
import json
import os
from typing import List

import httpx
from fastapi import APIRouter, Depends, File, UploadFile
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..deps import get_current_user
from ..models import User
from ..utils import ApiError, ok

router = APIRouter(prefix="/api/interview", tags=["能力画像"])

DIFY_USER = "job-parser-backend"


async def _run_workflow(key: str, inputs: dict, timeout: float = 240.0) -> dict:
    """调用 Dify workflow（blocking）。业务失败（ok != 1）抛 ApiError(400)。"""
    if not settings.DIFY_BASE_URL or not key:
        raise ApiError(503, "Dify 工作流未配置：请检查 backend/.env")
    async with httpx.AsyncClient(timeout=httpx.Timeout(timeout, connect=10.0)) as client:
        r = await client.post(
            f"{settings.DIFY_BASE_URL}/workflows/run",
            headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
            json={"inputs": inputs, "response_mode": "blocking", "user": DIFY_USER},
        )
    if r.status_code != 200:
        raise ApiError(502, f"Dify 执行失败（{r.status_code}）：{r.text[:300]}")
    data = r.json().get("data", {})
    if data.get("status") != "succeeded":
        raise ApiError(502, f"工作流执行失败：{data.get('error', '未知错误')}")
    outputs = data.get("outputs", {}) or {}
    if str(outputs.get("ok", "")) != "1":
        raise ApiError(400, outputs.get("error") or "工作流返回失败")
    return outputs


# ---------- 查询 ----------
@router.get("/profile")
def profile(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """当前用户的能力、已选岗位、推荐方向（读库）"""
    abilities = db.execute(
        text("""
            SELECT a.id, a.name
            FROM user_ability ua JOIN ability a ON a.id = ua.ability_id
            WHERE ua.user_id = :uid ORDER BY a.id
        """),
        {"uid": user.id},
    ).mappings().all()

    picked = db.execute(
        text("SELECT job_id FROM recommend_target WHERE user_id = :uid AND source = 'user_pick' ORDER BY job_id"),
        {"uid": user.id},
    ).mappings().all()

    recs = db.execute(
        text("""
            SELECT rt.job_id, j.name AS job_name, rt.coverage_rate, rt.source
            FROM recommend_target rt JOIN job j ON j.id = rt.job_id
            WHERE rt.user_id = :uid
            ORDER BY rt.coverage_rate DESC, rt.job_id
        """),
        {"uid": user.id},
    ).mappings().all()

    return ok({
        "abilities": [{"id": a["id"], "name": a["name"]} for a in abilities],
        "picked_jobs": [p["job_id"] for p in picked],
        "recommendations": [
            {
                "job_id": r["job_id"],
                "job_name": r["job_name"],
                "coverage_rate": r["coverage_rate"],
                "source": r["source"],
            }
            for r in recs
        ],
        "need_onboarding": len(picked) == 0,
    })


@router.get("/jobs")
def job_catalog(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.execute(text("SELECT id, name, description FROM job ORDER BY id")).mappings().all()
    return ok([{"id": r["id"], "name": r["name"], "description": r["description"]} for r in rows])


# ---------- 初次选岗（01） ----------
class PickIn(BaseModel):
    job_ids: List[int]


@router.post("/pick")
async def pick(body: PickIn, user: User = Depends(get_current_user)):
    ids = sorted({int(i) for i in (body.job_ids or []) if int(i) > 0})
    if not ids or len(ids) > 3:
        raise ApiError(400, "请选择 1-3 个目标岗位")
    outs = await _run_workflow(settings.DIFY_PICK_KEY, {
        "user_id": str(user.id),
        "job_ids": json.dumps(ids),
    })
    return ok({"job_ids": outs.get("job_ids"), "count": outs.get("count")}, "目标岗位已保存")


# ---------- 能力分析（02）：文字描述 ----------
class AbilityIn(BaseModel):
    description: str


@router.post("/ability")
async def analyze_ability(body: AbilityIn, user: User = Depends(get_current_user)):
    desc = (body.description or "").strip()
    if not desc:
        raise ApiError(400, "请输入能力描述")
    if len(desc) > 10000:
        raise ApiError(400, "描述过长（最多 10000 字）")
    outs = await _run_workflow(settings.DIFY_ABILITY_KEY, {
        "user_id": str(user.id),
        "description": desc,
    })
    return ok({
        "ability_names": outs.get("ability_names"),
        "count": outs.get("count"),
    }, f"本轮识别到 {outs.get('count')} 项能力")


# ---------- 简历分析（03）：上传文件 ----------
ALLOWED_EXTS = {".pdf", ".docx", ".txt", ".md"}


@router.post("/resume")
async def analyze_resume(
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
):
    filename = file.filename or "resume"
    ext = os.path.splitext(filename)[1].lower()
    if ext == ".doc":
        raise ApiError(400, "旧版 .doc 文件无法解析，请在 Word/WPS 中另存为 .docx 后上传")
    if ext not in ALLOWED_EXTS:
        raise ApiError(400, "仅支持 PDF / Word(.docx) / 文本文件（txt、md）")
    content = await file.read()
    if not content:
        raise ApiError(400, "文件为空")
    if len(content) > 10 * 1024 * 1024:
        raise ApiError(400, "文件超过 10MB")

    if not settings.DIFY_BASE_URL or not settings.DIFY_RESUME_KEY:
        raise ApiError(503, "Dify 简历分析工作流未配置")

    # 1) 上传文件到 Dify
    async with httpx.AsyncClient(timeout=httpx.Timeout(120.0, connect=10.0)) as client:
        up = await client.post(
            f"{settings.DIFY_BASE_URL}/files/upload",
            headers={"Authorization": f"Bearer {settings.DIFY_RESUME_KEY}"},
            files={"file": (filename, content, file.content_type or "application/octet-stream")},
            data={"user": DIFY_USER},
        )
    if up.status_code not in (200, 201):
        raise ApiError(502, f"Dify 文件上传失败（{up.status_code}）：{up.text[:200]}")
    file_id = up.json().get("id", "")

    # 2) 调用简历分析工作流
    outs = await _run_workflow(settings.DIFY_RESUME_KEY, {
        "user_id": str(user.id),
        "resume": {
            "type": "document",
            "transfer_method": "local_file",
            "upload_file_id": file_id,
        },
    })
    return ok({
        "ability_names": outs.get("ability_names"),
        "count": outs.get("count"),
    }, f"简历解析完成，识别到 {outs.get('count')} 项能力")


# ---------- 补足推荐（04） ----------
@router.post("/recommend")
async def recommend(user: User = Depends(get_current_user)):
    outs = await _run_workflow(settings.DIFY_RECOMMEND_KEY, {"user_id": str(user.id)})
    jobs = []
    try:
        jobs = json.loads(outs.get("jobs") or "[]")
        if not isinstance(jobs, list):
            jobs = []
    except Exception:
        jobs = []
    return ok({
        "jobs": jobs,
        "count": outs.get("count"),
        "warning": outs.get("warning") or "",
        "ability_count": outs.get("ability_count"),
        "picked_count": outs.get("picked_count"),
    }, f"已生成 {len(jobs)} 个推荐方向")
