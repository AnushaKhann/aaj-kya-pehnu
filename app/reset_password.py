"""For whoever runs the app, when someone forgets their password:
    python -m app.reset_password friend@example.com"""
import sys
from getpass import getpass

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.auth import LoginSession, User, hash_password
from app.database import engine

if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python -m app.reset_password <email>")
    with Session(engine) as s:
        user = s.scalar(select(User).where(User.email == sys.argv[1].strip().lower()))
        if user is None:
            sys.exit("No account with that email")
        password = getpass("New password (8+ characters): ")
        if len(password) < 8:
            sys.exit("Too short, nothing changed")
        user.password = hash_password(password)
        s.execute(delete(LoginSession).where(LoginSession.user_id == user.id))
        s.commit()
    print("Password changed.")