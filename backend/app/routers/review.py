"""面试专项复习：3 个 Dify workflow（开场 / 出题 / 判分）+ 掌握报告 / 历史做题

- 入口挂在「岗位列表」每行：job_record_id = job_records.id；技能取该记录的 skills
- 开场、出题只读；判分每次会写一条 ia_practice_record（后端做短时间防重）
"""
import json
import re
import uuid
from typing import List

import httpx
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..deps import get_current_user
from ..models import User
from ..utils import ApiError, ok

router = APIRouter(prefix="/api/review", tags=["面试专项复习"])


class RecordIn(BaseModel):
    job_record_id: int


class QuestionIn(BaseModel):
    job_record_id: int
    ability_ids: str = ""
    # 前端历史版本可能传数字，这里兼容 str/int
    ability_id: str | int = ""
    excluded_kp_ids: List = []
    asked_question_ids: List = []
    switch_from: str | int = ""
    prefer_ability_id: str | int = ""


class AnswerIn(BaseModel):
    job_record_id: int
    question_id: str | int
    user_input: str


def _check_keys():
    if not settings.DIFY_BASE_URL:
        raise ApiError(503, "Dify 未配置")
    if not (settings.DIFY_REVIEW_OPEN_KEY and settings.DIFY_REVIEW_QUESTION_KEY
            and settings.DIFY_REVIEW_GRADE_KEY):
        raise ApiError(503, "面试专项复习未配置：请检查 backend/.env")


async def _run_workflow(key: str, inputs: dict, timeout: float = 180.0) -> dict:
    _check_keys()
    payload = {"inputs": inputs, "response_mode": "blocking", "user": "web-" + uuid.uuid4().hex[:8]}
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(timeout, connect=10.0)) as client:
            r = await client.post(
                f"{settings.DIFY_BASE_URL}/workflows/run",
                headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                json=payload,
            )
    except httpx.HTTPError as exc:
        raise ApiError(502, f"无法连接 Dify：{exc}")
    if r.status_code != 200:
        raise ApiError(502, f"Dify 返回 {r.status_code}：{r.text[:200]}")
    d = r.json()
    data = d.get("data") or {}
    if data.get("status") != "succeeded":
        raise ApiError(502, f"工作流执行失败：{str(data.get('error') or '')[:300]}")
    return data.get("outputs") or {}


def _record_or_404(db: Session, user: User, record_id: int):
    row = db.execute(text("""
        SELECT id, user_id, job_title, skills
        FROM job_records WHERE id = :rid AND user_id = :uid
    """), {"rid": record_id, "uid": user.id}).mappings().first()
    if not row:
        raise ApiError(404, "岗位记录不存在")
    return row


def _parse_skills(row) -> List[str]:
    raw = row["skills"]
    if isinstance(raw, list):
        vals = raw
    elif isinstance(raw, str):
        try:
            vals = json.loads(raw)
        except Exception:
            vals = [x.strip() for x in raw.replace("，", ",").split(",") if x.strip()]
    else:
        vals = []
    out = []
    for x in vals:
        v = str(x).strip()
        if v and v not in out:
            out.append(v)
    return out[:60]


def _catalog_abilities(db: Session, title: str) -> List[dict]:
    """按岗位名模糊匹配 15 个岗位目录，取 job_ability 作为兜底能力清单"""
    tn = re.sub(r"\s+", "", title or "")
    if not tn:
        return []
    best, best_score = None, 0
    for j in db.execute(text("SELECT id, name FROM job")).mappings().all():
        n = re.sub(r"\s+", "", j["name"] or "")
        if not n:
            continue
        score = 0
        if n == tn:
            score = 100
        elif n in tn or tn in n:
            score = 80
        else:
            for token in ("Java", "前端", "全栈", "测试", "Android", "数据", "算法",
                          "产品", "运维", "安全", "UI", "项目", "人工智能", "Python"):
                if token in n and token in tn:
                    score += 10
        if score > best_score:
            best, best_score = j, score
    if not best or best_score < 10:
        return []
    return [dict(r) for r in db.execute(text("""
        SELECT a.id AS ability_id, a.name AS ability_name
        FROM job_ability ja JOIN ability a ON a.id = ja.ability_id
        WHERE ja.job_id = :jid ORDER BY a.id
    """), {"jid": best["id"]}).mappings().all()]


def _skills_for_record(db: Session, row) -> List[str]:
    skills = _parse_skills(row)
    if skills:
        return skills
    return [a["ability_name"] for a in _catalog_abilities(db, row["job_title"] or "")]


def _required_abilities(db: Session, skills: List[str]) -> List[dict]:
    if not skills:
        return []
    params, ph = {}, []
    for i, s in enumerate(skills[:60]):
        k = "s%d" % i
        params[k] = s
        ph.append(":" + k)
    return [dict(r) for r in db.execute(text(
        "SELECT DISTINCT a.id AS ability_id, a.name AS ability_name "
        "FROM ia_skill_map m JOIN ability a ON a.id = m.ability_id "
        "WHERE m.skill_name IN (" + ",".join(ph) + ") ORDER BY a.id"
    ), params).mappings().all()]


@router.post("/open")
async def open_session(body: RecordIn, user: User = Depends(get_current_user),
                       db: Session = Depends(get_db)):
    row = _record_or_404(db, user, body.job_record_id)
    skills = _skills_for_record(db, row)
    if not skills:
        raise ApiError(400, "该岗位暂无可练习的能力（岗位技能为空）")
    outputs = await _run_workflow(settings.DIFY_REVIEW_OPEN_KEY, {
        "user_id": str(user.id), "job_id": str(body.job_record_id),
        "skills": json.dumps(skills, ensure_ascii=False),
    }, timeout=60.0)
    if str(outputs.get("ok")) != "1":
        raise ApiError(400, outputs.get("error") or "开场失败")
    return ok(outputs)


@router.post("/question")
async def next_question(body: QuestionIn, user: User = Depends(get_current_user),
                        db: Session = Depends(get_db)):
    _record_or_404(db, user, body.job_record_id)
    outputs = await _run_workflow(settings.DIFY_REVIEW_QUESTION_KEY, {
        "user_id": str(user.id), "job_id": str(body.job_record_id),
        "ability_ids": body.ability_ids or "",
        "ability_id": str(body.ability_id or ""),
        "excluded_kp_ids": json.dumps(body.excluded_kp_ids or [], ensure_ascii=False),
        "asked_question_ids": json.dumps(body.asked_question_ids or [], ensure_ascii=False),
        "switch_from": str(body.switch_from or ""),
        "prefer_ability_id": str(body.prefer_ability_id or ""),
    }, timeout=60.0)
    if str(outputs.get("ok")) != "1":
        raise ApiError(400, outputs.get("error") or "取题失败")
    return ok(outputs)


@router.post("/answer")
async def answer(body: AnswerIn, user: User = Depends(get_current_user),
                 db: Session = Depends(get_db)):
    _record_or_404(db, user, body.job_record_id)
    qid = str(body.question_id or "").strip()
    if not qid.isdigit():
        raise ApiError(400, "question_id 不合法")
    answer_text = (body.user_input or "").strip()
    if not answer_text:
        raise ApiError(400, "请输入内容")
    if len(answer_text) > 5000:
        raise ApiError(400, "回答过长（最多 5000 字）")

    dup = db.execute(text("""
        SELECT record_id FROM ia_practice_record
        WHERE user_id = :uid AND job_id = :jid AND question_id = :qid
          AND created_at > NOW() - INTERVAL 15 SECOND
        LIMIT 1
    """), {"uid": user.id, "jid": body.job_record_id, "qid": int(qid)}).first()
    if dup:
        raise ApiError(409, "这道题刚刚已提交，请勿重复提交")

    outputs = await _run_workflow(settings.DIFY_REVIEW_GRADE_KEY, {
        "user_id": str(user.id), "job_id": str(body.job_record_id),
        "question_id": qid, "user_input": answer_text,
    }, timeout=300.0)
    if str(outputs.get("ok")) != "1":
        raise ApiError(400, outputs.get("error") or "判分失败")
    return ok(outputs)


@router.get("/report")
def report(job_record_id: int, user: User = Depends(get_current_user),
           db: Session = Depends(get_db)):
    row = _record_or_404(db, user, job_record_id)
    skills = _skills_for_record(db, row)
    required = _required_abilities(db, skills)
    if not required:
        required = _catalog_abilities(db, row["job_title"] or "")

    stats = {r["ability_id"]: dict(r) for r in db.execute(text("""
        SELECT a.id AS ability_id, a.name AS ability_name,
               COUNT(*) AS done_cnt, SUM(r.weight) AS w_sum,
               ROUND(SUM(r.weight) / COUNT(*) * 100, 1) AS mastery_pct,
               SUM(CASE WHEN r.weight >= 0.8 THEN 1 ELSE 0 END) AS good_cnt
        FROM ia_practice_record r
        JOIN ia_question q ON q.question_id = r.question_id
        JOIN ia_knowledge_point kp ON kp.kp_id = q.kp_id
        JOIN ability a ON a.id = kp.ability_id
        WHERE r.user_id = :uid AND r.job_id = :jid
        GROUP BY a.id, a.name
    """), {"uid": user.id, "jid": job_record_id}).mappings().all()}
    ab_names = {r["id"]: r["name"] for r in db.execute(text("SELECT id, name FROM ability")).mappings().all()}

    items, seen = [], set()
    for a in required:
        st = stats.get(a["ability_id"], {})
        items.append({
            "ability_id": a["ability_id"], "ability_name": a["ability_name"],
            "required": True, "done_cnt": int(st.get("done_cnt") or 0),
            "w_sum": float(st.get("w_sum") or 0),
            "mastery_pct": float(st["mastery_pct"]) if st.get("mastery_pct") is not None else None,
            "good_cnt": int(st.get("good_cnt") or 0),
        })
        seen.add(a["ability_id"])
    for aid, st in stats.items():
        if aid in seen:
            continue
        items.append({
            "ability_id": aid, "ability_name": ab_names.get(aid, ""), "required": False,
            "done_cnt": int(st["done_cnt"]), "w_sum": float(st["w_sum"]),
            "mastery_pct": float(st["mastery_pct"]) if st["mastery_pct"] is not None else None,
            "good_cnt": int(st["good_cnt"]),
        })
    # 练过的按掌握度从高到低，没练过的排后面（与交付包一致）
    items.sort(key=lambda x: (x["mastery_pct"] is None, -(x["mastery_pct"] or 0)))
    return ok({"job_record_id": job_record_id, "job_title": row["job_title"] or "", "items": items})


@router.get("/history")
def history(job_record_id: int, user: User = Depends(get_current_user),
            db: Session = Depends(get_db)):
    _record_or_404(db, user, job_record_id)
    rows = db.execute(text("""
        SELECT q.question_title, kp.kp_name, a.name AS ability_name, r.weight,
               DATE_FORMAT(r.created_at, '%Y-%m-%d %H:%i') AS time
        FROM ia_practice_record r
        JOIN ia_question q ON q.question_id = r.question_id
        JOIN ia_knowledge_point kp ON kp.kp_id = q.kp_id
        JOIN ability a ON a.id = kp.ability_id
        WHERE r.user_id = :uid AND r.job_id = :jid
        ORDER BY r.weight ASC, r.created_at DESC
        LIMIT 200
    """), {"uid": user.id, "jid": job_record_id}).mappings().all()
    items = []
    for r in rows:
        d = dict(r)
        d["weight"] = float(d.get("weight") or 0)
        d["question"] = d.get("question_title") or ""
        items.append(d)
    return ok({"job_record_id": job_record_id, "items": items})
