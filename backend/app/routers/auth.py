"""认证：登录 / 登出 / 当前用户（JWT 存放于 HttpOnly Cookie）"""
from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..deps import COOKIE_NAME, get_current_user
from ..models import User
from ..security import create_access_token, verify_password
from ..utils import ApiError, ok

router = APIRouter(prefix="/api/auth", tags=["认证"])


class LoginIn(BaseModel):
    username: str
    password: str


def _user_info(user: User) -> dict:
    return {
        "id": user.id,
        "username": user.username,
        "real_name": user.real_name,
    }


@router.post("/login")
def login(body: LoginIn, response: Response, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == body.username.strip()).first()
    if not user or not verify_password(body.password, user.password_hash):
        raise ApiError(401, "用户名或密码错误")
    token = create_access_token(user.id, user.username)
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        max_age=settings.TOKEN_EXPIRE_MINUTES * 60,
        path="/",
    )
    return ok(_user_info(user), "登录成功")


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(COOKIE_NAME, path="/")
    return ok(None, "已退出登录")


@router.get("/me")
def me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """当前用户信息 + 是否需要首次引导（recommend_target 中无 user_pick 记录则需引导）"""
    picked_count = db.execute(
        text("SELECT COUNT(*) FROM recommend_target WHERE user_id = :uid AND source = 'user_pick'"),
        {"uid": user.id},
    ).scalar() or 0
    info = _user_info(user)
    info["need_onboarding"] = picked_count == 0
    return ok(info)
