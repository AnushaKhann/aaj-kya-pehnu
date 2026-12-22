"""One-off: copy your local SQLite data and photos to the online database
and private storage. Set DATABASE_URL and the S3_* settings first, then:
    python -m app.migrate"""
import sys
from pathlib import Path

from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import Session

from app.auth import User
from app.database import Item, WearHistory, engine
from app.storage import store
from app.vision import prepare_image


def migrate(source, target) -> None:
    with Session(source) as a, Session(target) as b:
        if b.scalar(select(User.id).limit(1)):
            sys.exit("The target already has data. Stopping.")
        for model in (User, Item, WearHistory):
            for row in a.scalars(select(model)):
                data = {c.name: getattr(row, c.name) for c in model.__table__.columns}
                if model is Item:
                    name = Path(data["image_path"]).name
                    old = Path("data/images") / name
                    if not old.exists():
                        print("Missing photo, skipped item", data["id"])
                        continue
                    key = f"users/{data['user_id']}/{name}"
                    store.put(key, prepare_image(old))
                    data["image_path"] = key
                b.add(model(**data))
            b.flush()
        if target.dialect.name == "postgresql":
            for table in ("users", "items", "wear_history"):
                b.execute(text(f"SELECT setval(pg_get_serial_sequence('{table}', 'id'), "
                               f"COALESCE((SELECT MAX(id) FROM {table}), 1))"))
        b.commit()
    print("Done. Log in again on the new site.")


if __name__ == "__main__":
    if engine.dialect.name == "sqlite":
        sys.exit("Set DATABASE_URL to your online database first.")
    migrate(create_engine("sqlite:///data/wardrobe.db"), engine)