import uuid
from datetime import datetime

from pydantic import BaseModel, EmailStr, Field


class AuthInput(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=8)
    display_name: str | None = None


class UserResponse(BaseModel):
    id: uuid.UUID
    email: EmailStr
    display_name: str | None = None
    created_at: datetime


class MeResponse(BaseModel):
    user: UserResponse


class UserExportResponse(BaseModel):
    user: UserResponse
    games: list = []
    analyses: list = []
    puzzle_attempts: list = []
