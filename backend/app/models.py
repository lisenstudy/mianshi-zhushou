"""ORM 模型"""
from sqlalchemy import (BigInteger, Column, DateTime, ForeignKey, String, Text,
                        func)
from sqlalchemy.orm import relationship

from .db import Base


class User(Base):
    __tablename__ = "users"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    username = Column(String(50), nullable=False, unique=True)
    password_hash = Column(String(255), nullable=False)
    real_name = Column(String(50), nullable=False)
    created_at = Column(DateTime, server_default=func.now())


class JobRecord(Base):
    __tablename__ = "job_records"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    user_id = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    job_title = Column(String(100), default="")
    salary_range = Column(String(100), default="")
    location = Column(String(100), default="")
    experience_requirement = Column(String(100), default="")
    education_requirement = Column(String(100), default="")
    skills = Column(Text)            # JSON 数组字符串
    responsibilities = Column(Text)  # JSON 数组字符串
    requirements = Column(Text)      # JSON 数组字符串
    image_path = Column(String(500), default="")
    created_at = Column(DateTime, server_default=func.now())

    user = relationship("User")
