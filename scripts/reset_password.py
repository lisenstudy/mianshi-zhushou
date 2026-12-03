# -*- coding: utf-8 -*-
"""重置平台用户密码

用法（在仓库根目录、已安装 backend/requirements.txt 的环境中）：
    python scripts/reset_password.py <username> [new_password]

不传 new_password 时会从终端安全读取。
"""
import getpass
import sys
from pathlib import Path

from sqlalchemy import text

BACKEND = Path(__file__).resolve().parents[1] / "backend"
sys.path.insert(0, str(BACKEND))

from app.db import engine  # noqa: E402
from app.security import hash_password  # noqa: E402


def main() -> int:
    if len(sys.argv) < 2:
        print("用法: python scripts/reset_password.py <username> [new_password]")
        return 1
    username = sys.argv[1]
    password = sys.argv[2] if len(sys.argv) > 2 else getpass.getpass("新密码: ")
    if not password:
        print("密码不能为空")
        return 1

    with engine.begin() as conn:
        result = conn.execute(
            text("UPDATE users SET password_hash = :h WHERE username = :u"),
            {"h": hash_password(password), "u": username},
        )
    if result.rowcount == 0:
        print(f"未找到用户：{username}")
        return 1
    print(f"已重置用户 {username} 的密码")
    return 0


if __name__ == "__main__":
    sys.exit(main())
