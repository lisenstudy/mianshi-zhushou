"""全局配置：从 backend/.env 读取"""
import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


class Settings:
    DB_HOST = os.getenv("DB_HOST", "127.0.0.1")
    DB_PORT = int(os.getenv("DB_PORT", "3306"))
    DB_USER = os.getenv("DB_USER", "root")
    DB_PASSWORD = os.getenv("DB_PASSWORD", "")
    DB_NAME = os.getenv("DB_NAME", "job_parser")

    @property
    def DATABASE_URL(self) -> str:
        return (
            f"mysql+pymysql://{self.DB_USER}:{self.DB_PASSWORD}"
            f"@{self.DB_HOST}:{self.DB_PORT}/{self.DB_NAME}?charset=utf8mb4"
        )

    SECRET_KEY = os.getenv("SECRET_KEY", "job-parser-secret")
    ALGORITHM = "HS256"
    TOKEN_EXPIRE_MINUTES = int(os.getenv("TOKEN_EXPIRE_MINUTES", "480"))

    DIFY_BASE_URL = os.getenv("DIFY_BASE_URL", "").rstrip("/")
    DIFY_APP_KEY = os.getenv("DIFY_APP_KEY", "")
    # 题库练习（Service API）
    DIFY_EXAM_APP_KEY = os.getenv("DIFY_EXAM_APP_KEY", "")
    # 制定学习计划（Service API）
    DIFY_STUDY_PLAN_APP_KEY = os.getenv("DIFY_STUDY_PLAN_APP_KEY", "")
    # 面试专项复习（开场 / 出题 / 判分，Service API workflow）
    DIFY_REVIEW_OPEN_KEY = os.getenv("DIFY_REVIEW_OPEN_KEY", "")
    DIFY_REVIEW_QUESTION_KEY = os.getenv("DIFY_REVIEW_QUESTION_KEY", "")
    DIFY_REVIEW_GRADE_KEY = os.getenv("DIFY_REVIEW_GRADE_KEY", "")
    # 岗位记录管理（Dify 直连数据库：增删改查）
    DIFY_CRUD_APP_KEY = os.getenv("DIFY_CRUD_APP_KEY", "")
    # 能力画像（面试助手 4 个工作流）
    DIFY_PICK_KEY = os.getenv("DIFY_PICK_KEY", "")
    DIFY_ABILITY_KEY = os.getenv("DIFY_ABILITY_KEY", "")
    DIFY_RESUME_KEY = os.getenv("DIFY_RESUME_KEY", "")
    DIFY_RECOMMEND_KEY = os.getenv("DIFY_RECOMMEND_KEY", "")

    # 生成简历与优化（Service API）
    DIFY_RESUME_GEN_APP_KEY = os.getenv("DIFY_RESUME_GEN_APP_KEY", "")

    BASE_DIR = BASE_DIR
    UPLOAD_DIR = str((BASE_DIR / os.getenv("UPLOAD_DIR", "uploads")).resolve())
    FRONTEND_DIR = str((BASE_DIR.parent / "frontend").resolve())


settings = Settings()
