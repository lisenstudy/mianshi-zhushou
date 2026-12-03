"""岗位截图解析系统 - API 入口（端口 8001）"""
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from .config import settings
from .db import Base, engine
from . import models  # noqa: F401  注册 ORM 模型
from .routers import auth, exam, interview, records, resume_gen, review, study_plan
from .utils import ApiError, ok


@asynccontextmanager
async def lifespan(app: FastAPI):
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    Base.metadata.create_all(bind=engine)  # 幂等兜底
    yield


app = FastAPI(title="岗位截图解析系统", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(ApiError)
async def api_error_handler(request: Request, exc: ApiError):
    return JSONResponse(
        status_code=exc.code,
        content={"code": exc.code, "message": exc.message, "data": None},
    )


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError):
    first = exc.errors()[0] if exc.errors() else {}
    loc = ".".join(str(x) for x in first.get("loc", []) if x != "body")
    return JSONResponse(
        status_code=422,
        content={"code": 422, "message": f"参数校验失败 {loc}: {first.get('msg', '')}", "data": None},
    )


@app.get("/api/health")
def health():
    return ok({"status": "up"})


@app.get("/")
def root():
    return RedirectResponse("/login.html")


app.include_router(auth.router)
app.include_router(records.router)
app.include_router(interview.router)
app.include_router(resume_gen.router)
app.include_router(exam.router)
app.include_router(study_plan.router)
app.include_router(review.router)

# 静态资源：上传的图片 与 前端页面
os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=settings.UPLOAD_DIR), name="uploads")
app.mount("/", StaticFiles(directory=settings.FRONTEND_DIR, html=True), name="frontend")
