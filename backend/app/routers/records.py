"""岗位截图解析：图片保存 + 调用 Dify（Dify 直连数据库完成增删改查）"""
import json
import os
import uuid
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..deps import get_current_user
from ..dify_client import DifyError, parse_rows, run_crud, upload_file
from ..models import User
from ..utils import ApiError, ok

router = APIRouter(prefix="/api", tags=["岗位记录"])

MAX_FILES = 4
MAX_SIZE = 10 * 1024 * 1024  # 10MB
ALLOWED_EXTS = {".jpg", ".jpeg", ".png", ".gif", ".webp"}


def serialize_row(row: dict) -> dict:
    """把 Dify 返回的记录行转成前端格式"""
    def _loads(v):
        try:
            data = json.loads(v) if isinstance(v, str) else (v or [])
            return data if isinstance(data, list) else []
        except Exception:
            return []

    created = row.get("created_at") or ""
    if isinstance(created, str):
        created = created.replace("T", " ")[:16]

    def _num(v):
        try:
            return int(v)
        except Exception:
            return None

    return {
        "id": _num(row.get("id")),
        "job_title": row.get("job_title") or "",
        "salary_range": row.get("salary_range") or "",
        "location": row.get("location") or "",
        "experience_requirement": row.get("experience_requirement") or "",
        "education_requirement": row.get("education_requirement") or "",
        "skills": _loads(row.get("skills")),
        "responsibilities": _loads(row.get("responsibilities")),
        "requirements": _loads(row.get("requirements")),
        "image_url": ("/" + str(row.get("image_path"))) if row.get("image_path") else "",
        "job_url": row.get("job_url") or "",
        "company": row.get("company") or "",
        "interview_scheduled": row.get("interview_scheduled") or "",
        "first_round_passed": row.get("first_round_passed") or "",
        "interview_passed": row.get("interview_passed") or "",
        "created_at": created,
    }


@router.post("/parse")
async def parse(
    job_url: str = Form(""),
    files: List[UploadFile] = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """上传截图 → 保存图片 → Dify 解析并写入数据库（INSERT）→ Dify 查询返回新记录"""
    link = (job_url or "").strip()
    if not link:
        raise ApiError(400, "请输入这个岗位的跳转链接")
    if len(link) > 500:
        raise ApiError(400, "岗位链接过长（最多 500 字符）")
    if not files:
        raise ApiError(400, "请至少上传一张截图")
    if len(files) > MAX_FILES:
        raise ApiError(400, f"最多上传 {MAX_FILES} 张截图")

    user_dir = Path(settings.UPLOAD_DIR) / str(user.id)
    user_dir.mkdir(parents=True, exist_ok=True)

    saved = []        # 本地图片信息（相对路径）
    dify_files = []   # 待上传 Dify 的图片内容
    for f in files:
        content_type = (f.content_type or "").lower()
        ext = os.path.splitext(f.filename or "")[1].lower()
        if not content_type.startswith("image/") and ext not in ALLOWED_EXTS:
            raise ApiError(400, f"仅支持图片文件：{f.filename}")
        content = await f.read()
        if not content:
            raise ApiError(400, f"文件为空：{f.filename}")
        if len(content) > MAX_SIZE:
            raise ApiError(400, f"图片超过 10MB：{f.filename}")
        if ext not in ALLOWED_EXTS:
            ext = ".png"
        name = f"{uuid.uuid4().hex}{ext}"
        (user_dir / name).write_bytes(content)
        saved.append({"rel": f"uploads/{user.id}/{name}"})
        dify_files.append({
            "content": content,
            "filename": f.filename or name,
            "content_type": content_type or "image/png",
        })

    try:
        # 1) 上传图片到 Dify
        file_objs = []
        for it in dify_files:
            fid = await upload_file(it["content"], it["filename"], it["content_type"])
            file_objs.append({
                "type": "image",
                "transfer_method": "local_file",
                "upload_file_id": fid,
            })

        # 2) Dify 解析并按 user_id 写入数据库（含岗位链接与公司名称）
        outputs = await run_crud(
            "insert", user.id,
            files=file_objs,
            image_paths=[s["rel"] for s in saved],
            job_url=link,
        )
        row_count = int(outputs.get("row_count") or 0)

        # 3) 由 Dify 查询刚写入的记录（按 id 倒序）
        sel = await run_crud("select", user.id)
        rows = parse_rows(sel)
        latest = rows[:row_count] if row_count > 0 else rows[:1]
    except DifyError as e:
        raise ApiError(502, str(e))

    if not latest:
        raise ApiError(422, "未能从截图中识别出岗位信息，请上传更清晰的截图")

    return ok([serialize_row(r) for r in latest], f"解析成功，已保存 {row_count} 条记录")


@router.get("/records")
async def list_records(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """由 Dify 查询当前用户的历史记录"""
    try:
        outputs = await run_crud("select", user.id)
    except DifyError as e:
        raise ApiError(502, str(e))
    rows = parse_rows(outputs)
    return ok([serialize_row(r) for r in rows])


@router.get("/records/{record_id}")
async def get_record(
    record_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        outputs = await run_crud("select", user.id, record_id=str(record_id))
    except DifyError as e:
        raise ApiError(502, str(e))
    rows = parse_rows(outputs)
    if not rows:
        raise ApiError(404, "记录不存在")
    return ok(serialize_row(rows[0]))


class RecordUpdateIn(BaseModel):
    """可更新字段（均为可选；未传的字段不修改）"""
    job_title: Optional[str] = None
    salary_range: Optional[str] = None
    location: Optional[str] = None
    experience_requirement: Optional[str] = None
    education_requirement: Optional[str] = None
    skills: Optional[List[str]] = None
    responsibilities: Optional[List[str]] = None
    requirements: Optional[List[str]] = None
    job_url: Optional[str] = None
    company: Optional[str] = None
    interview_scheduled: Optional[str] = None
    first_round_passed: Optional[str] = None
    interview_passed: Optional[str] = None


@router.put("/records/{record_id}")
async def update_record(
    record_id: int,
    body: RecordUpdateIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """由 Dify 更新记录（仅更新传入的字段，且限本人）"""
    fields = {k: v for k, v in body.model_dump().items() if v is not None}
    if not fields:
        raise ApiError(400, "没有需要更新的字段")
    # 三个面试进度字段只允许「是 / 否」
    yn_fields = ("interview_scheduled", "first_round_passed", "interview_passed")
    for k in yn_fields:
        v = fields.get(k)
        if v is not None and v not in ("是", "否"):
            raise ApiError(400, "面试进度字段只能是「是」或「否」")
    try:
        # 先确认记录存在且属于当前用户
        sel = await run_crud("select", user.id, record_id=str(record_id))
        if not parse_rows(sel):
            raise ApiError(404, "记录不存在")
        await run_crud("update", user.id, record_id=str(record_id), update_fields=fields)
        # 返回更新后的记录
        after = await run_crud("select", user.id, record_id=str(record_id))
        rows = parse_rows(after)
    except DifyError as e:
        raise ApiError(502, str(e))

    if not rows:
        raise ApiError(404, "记录不存在")
    return ok(serialize_row(rows[0]), "更新成功")


@router.delete("/records/{record_id}")
async def delete_record(
    record_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """由 Dify 删除记录（限本人），并清理本地图片文件"""
    try:
        sel = await run_crud("select", user.id, record_id=str(record_id))
        rows = parse_rows(sel)
        if not rows:
            raise ApiError(404, "记录不存在")
        image_path = rows[0].get("image_path") or ""
        await run_crud("delete", user.id, record_id=str(record_id))
    except DifyError as e:
        raise ApiError(502, str(e))
    except ApiError:
        raise

    if image_path:
        try:
            fp = Path(settings.UPLOAD_DIR) / str(user.id) / Path(str(image_path)).name
            if fp.exists():
                fp.unlink()
        except Exception:
            pass
    return ok(None, "删除成功")
