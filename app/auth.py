"""Accounts and cookie sessions, using only the standard library for hashing."""
import hashlib
import hmac
import os
import secrets
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Cookie, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.config import settings
from app.database import Base, engine

DAYS = 30
SECURE = os.getenv("COOKIE_SECURE") == "1"  # set on the HTTPS deployment
router = APIRouter(prefix="/auth")
failures = defaultdict(list)  # in memory: fine for a single server


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(unique=True)
    name: Mapped[str]
    password: Mapped[str]


class LoginSession(Base):
    __tablename__ = "sessions"
    token_hash: Mapped[str] = mapped_column(primary_key=True)
    user_id: Mapped[int]
    expires: Mapped[datetime]


Base.metadata.create_all(engine)


def now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def sha(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def hash_password(password: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    key = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)
    return f"{salt.hex()}:{key.hex()}"


def check_password(password: str, stored: str) -> bool:
    salt = bytes.fromhex(stored.split(":")[0])
    return hmac.compare_digest(hash_password(password, salt), stored)


def current_user(session: str | None = Cookie(None)) -> int:
    with Session(engine) as s:
        row = s.get(LoginSession, sha(session)) if session else None
        if row is None or row.expires < now():
            raise HTTPException(401, "Please log in")
        return row.user_id


def sign_in(user: User, response: Response) -> dict:
    token = secrets.token_urlsafe(32)
    with Session(engine) as s:
        s.add(LoginSession(token_hash=sha(token), user_id=user.id,
                           expires=now() + timedelta(days=DAYS)))
        s.commit()
    response.set_cookie("session", token, max_age=DAYS * 86400,
                        httponly=True, samesite="lax", secure=SECURE)
    return {"id": user.id, "name": user.name}


class Login(BaseModel):
    email: str = Field(pattern=r"^\s*[^@\s]+@[^@\s]+\.[^@\s]+\s*$", max_length=200)
    password: str = Field(min_length=8, max_length=128)


class Register(Login):
    name: str = Field(min_length=1, max_length=60)
    invite: str = Field("", max_length=100)


@router.post("/register", status_code=201)
def register(body: Register, response: Response):
    if settings.invite_code and not hmac.compare_digest(
            body.invite.encode(), settings.invite_code.encode()):
        raise HTTPException(403, "A valid invite code is needed to sign up")
    user = User(email=body.email.strip().lower(), name=body.name.strip(),
                password=hash_password(body.password))
    with Session(engine, expire_on_commit=False) as s:
        s.add(user)
        try:
            s.commit()
        except IntegrityError:
            raise HTTPException(409, "That email already has an account")
    return sign_in(user, response)


@router.post("/login")
def login(body: Login, response: Response):
    email = body.email.strip().lower()
    failures[email] = [t for t in failures[email] if time.time() - t < 900]
    if len(failures[email]) >= 5:
        raise HTTPException(429, "Too many attempts. Try again in 15 minutes")
    with Session(engine) as s:
        user = s.scalar(select(User).where(User.email == email))
    if user is None or not check_password(body.password, user.password):
        failures[email].append(time.time())
        raise HTTPException(401, "Wrong email or password")
    return sign_in(user, response)


@router.get("/me")
def me(user_id: int = Depends(current_user)):
    with Session(engine) as s:
        user = s.get(User, user_id)
        return {"id": user.id, "name": user.name}


@router.post("/logout")
def logout(response: Response, session: str | None = Cookie(None)):
    with Session(engine) as s:
        row = s.get(LoginSession, sha(session)) if session else None
        if row:
            s.delete(row)
            s.commit()
    response.delete_cookie("session")
    return {"ok": True}