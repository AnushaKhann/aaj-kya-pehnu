"""Account management: change password, delete account and all its data."""
import time

from fastapi import APIRouter, Cookie, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.auth import (LoginSession, User, check_password, current_user,
                      failures, hash_password, sha)
from app.database import Item, WearHistory, engine
from app.storage import store

router = APIRouter(prefix="/account")


class Confirm(BaseModel):
    password: str = Field(max_length=128)


class NewPassword(Confirm):
    new_password: str = Field(min_length=8, max_length=128)


def verify(s: Session, user_id: int, password: str) -> User:
    """Re-check the password before anything sensitive, with a try limit."""
    user = s.get(User, user_id)
    tries = failures[user.email] = [
        t for t in failures[user.email] if time.time() - t < 900]
    if len(tries) >= 5:
        raise HTTPException(429, "Too many attempts. Try again in 15 minutes")
    if not check_password(password, user.password):
        tries.append(time.time())
        raise HTTPException(403, "Your current password is wrong")
    return user


@router.get("")
def details(user_id: int = Depends(current_user)):
    with Session(engine) as s:
        return {"email": s.get(User, user_id).email}


@router.post("/password")
def change_password(body: NewPassword, user_id: int = Depends(current_user),
                    session: str = Cookie()):
    with Session(engine) as s:
        verify(s, user_id, body.password).password = hash_password(body.new_password)
        s.execute(delete(LoginSession).where(  # log out every other device
            LoginSession.user_id == user_id,
            LoginSession.token_hash != sha(session)))
        s.commit()
    return {"ok": True}


@router.post("/delete")
def delete_account(body: Confirm, response: Response,
                   user_id: int = Depends(current_user)):
    with Session(engine) as s:
        user = verify(s, user_id, body.password)
        # photos first: if storage fails, the account stays and can be retried
        for key in s.scalars(select(Item.image_path).where(Item.user_id == user_id)):
            store.delete(key)
        for model in (Item, WearHistory, LoginSession):
            s.execute(delete(model).where(model.user_id == user_id))
        s.delete(user)
        s.commit()
    response.delete_cookie("session")
    return {"ok": True}