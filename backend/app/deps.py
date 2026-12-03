"""依赖：从 HttpOnly Cookie 中解析当前登录用户"""
from typing import Optional

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from .db import get_db
from .models import User
from .security import decode_access_token
from .utils import ApiError

COOKIE_NAME = "jp_access_token"


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    token: Optional[str] = request.cookies.get(COOKIE_NAME)
    if not token:
        raise ApiError(401, "未登录或登录已过期")
    try:
        payload = decode_access_token(token)
    except Exception:
        raise ApiError(401, "登录凭证无效或已过期")
    user = db.query(User).filter(User.id == int(payload.get("sub", 0))).first()
    if not user:
        raise ApiError(401, "用户不存在")
    return user
