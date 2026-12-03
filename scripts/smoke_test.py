# -*- coding: utf-8 -*-
"""部署后冒烟检查：登录 + 读取数据库接口（不调用 Dify 模型）"""
import os
import sys

import httpx

BASE = os.getenv("SMOKE_BASE_URL", "http://127.0.0.1:8001")
USER = os.getenv("SMOKE_USER", "admin")
PASSWORD = os.getenv("SMOKE_PASSWORD", "123456")


def main() -> int:
    client = httpx.Client(base_url=BASE, timeout=30.0)
    ok = True

    def check(name, method, path, **kwargs):
        nonlocal ok
        try:
            r = client.request(method, path, **kwargs)
            passed = r.status_code == 200 and (not r.text or r.json().get("code") == 200)
            print(("[OK]  " if passed else "[FAIL]") + f" {name}: HTTP {r.status_code}")
            if not passed:
                print("      " + r.text[:300])
                ok = False
            return r
        except Exception as exc:
            print(f"[FAIL] {name}: {exc}")
            ok = False
            return None

    check("健康检查", "GET", "/api/health")
    r = client.post("/api/auth/login", json={"username": USER, "password": PASSWORD})
    if r.status_code != 200:
        print(f"[FAIL] 登录: HTTP {r.status_code} {r.text[:200]}")
        return 1
    print("[OK]   登录")

    check("当前用户", "GET", "/api/auth/me")
    check("岗位列表", "GET", "/api/records")
    check("能力画像", "GET", "/api/interview/profile")
    check("岗位目录", "GET", "/api/interview/jobs")
    check("学习计划", "GET", "/api/study-plan/days")

    print("\n结果:", "全部通过" if ok else "存在失败项，请检查后端日志 / .env / 数据库")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
