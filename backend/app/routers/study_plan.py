"""制定学习计划：代理 Dify Chatflow（Service API /v1/chat-messages）

- 查看推荐方向 → 选择岗位 → 生成 7 天学习计划写入 user_study_plan
- 支持“开始今日练习 / 作答批改”多轮对话
"""
import json
import re

import httpx
from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..deps import get_current_user
from ..models import User
from ..utils import ApiError, ok

router = APIRouter(prefix="/api/study-plan", tags=["制定学习计划"])


class ChatIn(BaseModel):
    query: str
    conversation_id: str = ""


class CompleteIn(BaseModel):
    completed: bool = True
    question_seq: int | None = None


def _fmt_dt(v):
    return v.strftime("%Y-%m-%d %H:%M:%S") if v else None


def _json_list(v):
    if isinstance(v, list):
        return v
    if isinstance(v, str):
        try:
            x = json.loads(v)
            return x if isinstance(x, list) else []
        except Exception:
            return []
    return []


def _json_questions(row):
    """把 practice_questions / completed_questions 解析成题目列表；旧数据回退为单题"""
    raw = _json_list(row.get("practice_questions"))
    completed = set()
    for x in _json_list(row.get("completed_questions")):
        try:
            completed.add(int(x))
        except Exception:
            pass
    qs = []
    for i, x in enumerate(raw):
        if not isinstance(x, dict):
            continue
        try:
            seq = int(x.get("seq") or i + 1)
        except Exception:
            seq = i + 1
        qs.append({
            "seq": seq,
            "source": str(x.get("source") or "plan"),
            "qid": str(x.get("qid") or ""),
            "question": str(x.get("question") or ""),
            "reference": str(x.get("reference") or ""),
            "is_completed": seq in completed,
        })
    if not qs:
        qs = [{
            "seq": 1,
            "source": str(row.get("practice_source") or "plan"),
            "qid": str(row.get("practice_qid") or ""),
            "question": str(row.get("practice_task") or ""),
            "reference": str(row.get("study_note") or ""),
            "is_completed": bool(row.get("is_completed")),
        }]
    return qs


def _sse(obj: dict) -> bytes:
    return ("data: " + json.dumps(obj, ensure_ascii=False) + "\n\n").encode("utf-8")


@router.get("/days")
def days(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """当前用户所有岗位的 7 天学习计划（plan_source='study_plan'，按生成时间倒序）"""
    jobs = db.execute(text("""
        SELECT p.job_id, j.name AS job_name, MAX(p.create_time) AS generated_at
        FROM user_study_plan p
        LEFT JOIN job j ON j.id = p.job_id
        WHERE p.user_id = :uid AND p.plan_source = 'study_plan'
        GROUP BY p.job_id, j.name
        ORDER BY generated_at DESC
    """), {"uid": user.id}).mappings().all()
    if not jobs:
        return ok({"jobs": []})

    result = []
    for job in jobs:
        rows = db.execute(text("""
            SELECT p.id, p.plan_day, p.study_topic, p.study_note, p.practice_task,
                   p.is_completed, p.completed_at, p.practice_source, p.practice_qid,
                   p.practice_questions, p.completed_questions
            FROM user_study_plan p
            JOIN (
                SELECT plan_day, MAX(id) AS mid
                FROM user_study_plan
                WHERE user_id = :uid AND job_id = :jid AND plan_source = 'study_plan'
                GROUP BY plan_day
            ) t ON t.mid = p.id
            ORDER BY p.plan_day
        """), {"uid": user.id, "jid": job["job_id"]}).mappings().all()

        items = []
        for r in rows:
            d = dict(r)
            qs = _json_questions(d)
            d.pop("practice_questions", None)
            d.pop("completed_questions", None)
            d["is_completed"] = bool(d.get("is_completed"))
            d["completed_at"] = _fmt_dt(d.get("completed_at"))
            d["questions_total"] = len(qs)
            d["questions_done"] = sum(1 for q in qs if q["is_completed"])
            items.append(d)
        result.append({
            "job_id": job["job_id"],
            "job_name": job["job_name"] or "",
            "generated_at": _fmt_dt(job["generated_at"]),
            "items": items,
        })
    return ok({"jobs": result})


@router.get("/days/{plan_id}/practice")
def day_practice(plan_id: int, user: User = Depends(get_current_user),
                 db: Session = Depends(get_db)):
    """取某天计划的练习题与参考答案（优先用 practice_source/practice_qid 查题库）"""
    row = db.execute(text("""
        SELECT p.*, j.name AS job_name
        FROM user_study_plan p
        LEFT JOIN job j ON j.id = p.job_id
        WHERE p.id = :pid AND p.user_id = :uid AND p.plan_source = 'study_plan'
    """), {"pid": plan_id, "uid": user.id}).mappings().first()
    if not row:
        raise ApiError(404, "该天学习计划不存在")

    total_days = db.execute(text("""
        SELECT COUNT(DISTINCT plan_day) AS n
        FROM user_study_plan
        WHERE user_id = :uid AND job_id = :jid AND plan_source = 'study_plan'
    """), {"uid": user.id, "jid": row["job_id"]}).scalar() or 1

    if _json_list(row.get("practice_questions")):
        qs = _json_questions(row)
        total = len(qs)
        done = sum(1 for q in qs if q["is_completed"])
        current = next((q for q in qs if not q["is_completed"]), qs[0])
        return ok({
            "plan_id": row["id"],
            "plan_day": row["plan_day"],
            "total_days": int(total_days),
            "job_id": row["job_id"],
            "job_name": row["job_name"] or "",
            "topic": row["study_topic"],
            "study_note": row["study_note"] or "",
            "practice_task": row["practice_task"] or "",
            "questions": qs,
            "completed_count": done,
            "total": total,
            "day_completed": bool(row["is_completed"]) or (total > 0 and done >= total),
            "question": current["question"],
            "reference": current["reference"],
            "source": current["source"],
            "qid": current["qid"],
            "seq": current["seq"],
            "is_completed": bool(row["is_completed"]),
        })

    task = str(row["practice_task"] or "").strip()
    note = str(row["study_note"] or "").strip()
    src = (row["practice_source"] or "").strip().lower()
    qid = row["practice_qid"]
    question, reference = task, note

    matched = False
    if qid:
        if src == "ia":
            q = db.execute(text(
                "SELECT question_title, scoring_points AS ref FROM ia_question WHERE question_id = :qid"),
                {"qid": qid}).mappings().first()
        elif src == "qb":
            q = db.execute(text(
                "SELECT question_title, standard_answer AS ref FROM question_bank WHERE id = :qid"),
                {"qid": qid}).mappings().first()
        elif src == "iq":
            q = db.execute(text(
                "SELECT question_title, standard_answer AS ref FROM interview_question WHERE interview_qid = :qid"),
                {"qid": qid}).mappings().first()
        else:
            q = None
        if q:
            # 题库可能被重建过，ID 指向的题必须与当天 practice_task 文本对得上
            nt = re.sub(r"\s+", "", task)
            nq = re.sub(r"\s+", "", q["question_title"] or "")
            if nq and (nq in nt or nt in nq):
                question = q["question_title"]
                reference = q["ref"] or reference
                matched = True
    if not matched:
        qid = None
        # 兜底 1：从 practice_task 中解析 ID，并校验标题
        m = re.search(r"(?:ID|id|编号)\s*[:：]?\s*(\d+)", task)
        if m:
            cand_id = m.group(1)
            for cand_src, sql in (("ia", "SELECT question_id AS qid, question_title, scoring_points AS ref FROM ia_question WHERE question_id = :qid"),
                                  ("qb", "SELECT id AS qid, question_title, standard_answer AS ref FROM question_bank WHERE id = :qid"),
                                  ("iq", "SELECT interview_qid AS qid, question_title, standard_answer AS ref FROM interview_question WHERE interview_qid = :qid")):
                q = db.execute(text(sql), {"qid": cand_id}).mappings().first()
                if q:
                    nt = re.sub(r"\s+", "", task)
                    nq = re.sub(r"\s+", "", q["question_title"] or "")
                    if nq and (nq in nt or nt in nq):
                        src, qid = cand_src, q["qid"]
                        question, reference = q["question_title"], q["ref"] or reference
                        matched = True
                        break
        # 兜底 2：用题目文本在题库中做去空格包含匹配，取在任务中出现最早的一道
        if not matched:
            norm = re.sub(r"\s+", "", task)
            cands = []
            for cand_src, sql in (
                ("ia", "SELECT question_id AS qid, question_title, scoring_points AS ref FROM ia_question WHERE LOCATE(REPLACE(question_title, ' ', ''), :task) > 0 ORDER BY LOCATE(REPLACE(question_title, ' ', ''), :task) LIMIT 1"),
                ("qb", "SELECT id AS qid, question_title, standard_answer AS ref FROM question_bank WHERE LOCATE(REPLACE(question_title, ' ', ''), :task) > 0 ORDER BY LOCATE(REPLACE(question_title, ' ', ''), :task) LIMIT 1"),
                ("iq", "SELECT interview_qid AS qid, question_title, standard_answer AS ref FROM interview_question WHERE LOCATE(REPLACE(question_title, ' ', ''), :task) > 0 ORDER BY LOCATE(REPLACE(question_title, ' ', ''), :task) LIMIT 1"),
            ):
                q = db.execute(text(sql), {"task": norm}).mappings().first()
                if q:
                    pos = norm.find(re.sub(r"\s+", "", q["question_title"]))
                    cands.append((pos if pos >= 0 else 10 ** 9, 0 if cand_src == "ia" else 1, cand_src, q))
            if cands:
                cands.sort(key=lambda x: (x[0], x[1]))
                _, _, src, q = cands[0]
                qid = q["qid"]
                question, reference = q["question_title"], q["ref"] or reference

    single = [{
        "seq": 1,
        "source": src or "plan",
        "qid": str(qid or ""),
        "question": question,
        "reference": reference,
        "is_completed": bool(row["is_completed"]),
    }]
    return ok({
        "plan_id": row["id"],
        "plan_day": row["plan_day"],
        "total_days": int(total_days),
        "job_id": row["job_id"],
        "job_name": row["job_name"] or "",
        "topic": row["study_topic"],
        "study_note": row["study_note"] or "",
        "practice_task": row["practice_task"] or "",
        "questions": single,
        "completed_count": 1 if row["is_completed"] else 0,
        "total": 1,
        "day_completed": bool(row["is_completed"]),
        "question": question,
        "reference": reference,
        "source": src or "plan",
        "qid": qid or 0,
        "seq": 1,
        "is_completed": bool(row["is_completed"]),
    })


@router.post("/days/{plan_id}/complete")
def day_complete(plan_id: int, body: CompleteIn,
                 user: User = Depends(get_current_user),
                 db: Session = Depends(get_db)):
    """批改后标记单题完成；当天所有题都完成时才标记当天完成"""
    row = db.execute(text("""
        SELECT id, is_completed, practice_task, practice_source, practice_qid,
               practice_questions, completed_questions
        FROM user_study_plan
        WHERE id = :pid AND user_id = :uid AND plan_source = 'study_plan'
    """), {"pid": plan_id, "uid": user.id}).mappings().first()
    if not row:
        raise ApiError(404, "该天学习计划不存在")

    qs = _json_questions(row)
    completed = set()
    for x in _json_list(row.get("completed_questions")):
        try:
            completed.add(int(x))
        except Exception:
            pass
    seqs = {q["seq"] for q in qs}

    target = body.question_seq
    if target is None:
        # 旧客户端不传题号时：只标记第一道未完成的题，避免一题就当整天完成
        target = next((q["seq"] for q in qs if not q["is_completed"]), qs[0]["seq"])
    try:
        target = int(target)
    except Exception:
        target = qs[0]["seq"]
    if target not in seqs:
        raise ApiError(400, "题目序号不合法")

    if body.completed:
        completed.add(target)
    else:
        completed.discard(target)

    day_done = bool(qs) and all(q["seq"] in completed for q in qs)
    cq = json.dumps(sorted(completed), ensure_ascii=False)
    db.execute(text("""
        UPDATE user_study_plan
        SET completed_questions = :cq,
            is_completed = :done,
            completed_at = CASE WHEN :done = 1 THEN NOW() ELSE NULL END
        WHERE id = :pid
    """), {"cq": cq, "done": 1 if day_done else 0, "pid": plan_id})
    db.commit()
    return ok({
        "plan_id": plan_id,
        "question_seq": target,
        "question_completed": target in completed,
        "completed_count": sum(1 for q in qs if q["seq"] in completed),
        "total": len(qs),
        "day_completed": day_done,
        "is_completed": day_done,
    })


@router.post("/chat")
async def chat(body: ChatIn, user: User = Depends(get_current_user)):
    query = (body.query or "").strip()
    if not query:
        raise ApiError(400, "请输入内容")
    if len(query) > 6000:
        raise ApiError(400, "内容过长（最多 6000 字）")
    if not settings.DIFY_BASE_URL or not settings.DIFY_STUDY_PLAN_APP_KEY:
        raise ApiError(503, "制定学习计划未配置：请检查 backend/.env 的 DIFY_STUDY_PLAN_APP_KEY")

    payload = {
        "inputs": {"user_id": user.id},
        "query": query,
        "response_mode": "streaming",
        "user": str(user.id),
        "conversation_id": body.conversation_id or "",
    }

    async def stream():
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(600.0, connect=10.0)) as client:
                req = client.build_request(
                    "POST",
                    f"{settings.DIFY_BASE_URL}/chat-messages",
                    headers={"Authorization": f"Bearer {settings.DIFY_STUDY_PLAN_APP_KEY}"},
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
