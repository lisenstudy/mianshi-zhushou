"""Dify Service API 客户端

岗位记录的增删改查全部由 Dify「岗位记录管理-Dify直连库」Workflow 完成：
后端只负责上传图片、传递 user_id 与图片路径，并解析 Dify 返回结果。
"""
import json

import httpx

from .config import settings

DIFY_USER = "job-parser-backend"


class DifyError(Exception):
    pass


def _headers(api_key: str) -> dict:
    return {"Authorization": f"Bearer {api_key}"}


def _crud_key() -> str:
    key = settings.DIFY_CRUD_APP_KEY
    if not settings.DIFY_BASE_URL or not key:
        raise DifyError("Dify CRUD 应用未配置：请检查 backend/.env 中 DIFY_BASE_URL 与 DIFY_CRUD_APP_KEY")
    return key


async def upload_file(content: bytes, filename: str, content_type: str) -> str:
    """上传文件到 Dify，返回 file_id"""
    api_key = _crud_key()
    async with httpx.AsyncClient(timeout=httpx.Timeout(120.0, connect=10.0)) as client:
        r = await client.post(
            f"{settings.DIFY_BASE_URL}/files/upload",
            headers=_headers(api_key),
            files={"file": (filename, content, content_type or "image/png")},
            data={"user": DIFY_USER},
        )
    if r.status_code not in (200, 201):
        raise DifyError(f"Dify 文件上传失败（{r.status_code}）：{r.text[:200]}")
    return r.json().get("id", "")


async def run_crud(action: str, user_id, files=None, image_paths=None,
                   record_id: str = "", job_url: str = "",
                   update_fields: dict = None, timeout: float = 300.0) -> dict:
    """调用「岗位记录管理」Workflow。

    action: insert / select / delete
    返回 outputs（含 result_text / result_json 等）
    """
    api_key = _crud_key()
    inputs = {"action": action, "user_id": str(user_id)}
    if files:
        inputs["files"] = files
    if image_paths is not None:
        inputs["image_paths"] = json.dumps(image_paths, ensure_ascii=False)
    if record_id:
        inputs["record_id"] = str(record_id)
    if job_url:
        inputs["job_url"] = job_url
    if update_fields:
        inputs["update_fields"] = json.dumps(update_fields, ensure_ascii=False)

    async with httpx.AsyncClient(timeout=httpx.Timeout(timeout, connect=10.0)) as client:
        r = await client.post(
            f"{settings.DIFY_BASE_URL}/workflows/run",
            headers={**_headers(api_key), "Content-Type": "application/json"},
            json={"inputs": inputs, "response_mode": "blocking", "user": DIFY_USER},
        )
    if r.status_code != 200:
        raise DifyError(f"Dify 执行失败（{r.status_code}）：{r.text[:300]}")
    data = r.json().get("data", {})
    if data.get("status") != "succeeded":
        raise DifyError(f"Dify 工作流执行失败：{data.get('error', '未知错误')}")
    return data.get("outputs", {}) or {}


def parse_rows(outputs: dict) -> list:
    """把 CRUD Workflow 的 result_json 解析为记录字典列表。

    Dify 返回结构形如：[{"result": [{...}, {...}]}]
    """
    data = outputs.get("result_json")
    rows = []
    if isinstance(data, list):
        for block in data:
            if isinstance(block, dict) and isinstance(block.get("result"), list):
                rows.extend(block["result"])
    elif isinstance(data, dict) and isinstance(data.get("result"), list):
        rows = data["result"]
    return rows
