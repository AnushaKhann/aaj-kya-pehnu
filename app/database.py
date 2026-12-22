"""SQLite storage for wardrobe items.

python -m app.database add <image> ["notes"]
python -m app.database list
python -m app.database fix <item_id> field=value ...
"""
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import JSON, create_engine, select
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column

from app.config import settings
from app.storage import store
from app.taxonomy import ClothingItem

url = settings.database_url
for old in ("postgres://", "postgresql://"):  # hosts give these; we use psycopg 3
    if url.startswith(old):
        url = "postgresql+psycopg://" + url[len(old):]
if url.startswith("sqlite"):
    Path("data").mkdir(exist_ok=True)
engine = create_engine(url, pool_pre_ping=True)

class Base(DeclarativeBase):
    pass


class Item(Base):
    __tablename__ = "items"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(index=True, default=1)
    image_path: Mapped[str]
    category: Mapped[str] = mapped_column(index=True)
    attributes: Mapped[dict] = mapped_column(JSON)  # the ClothingItem fields
    created_at: Mapped[datetime] = mapped_column(
        default=lambda: datetime.now(timezone.utc))


class WearHistory(Base):
    __tablename__ = "wear_history"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(index=True, default=1)
    item_ids: Mapped[list] = mapped_column(JSON)
    occasion: Mapped[str]
    weather: Mapped[dict] = mapped_column(JSON)
    accepted: Mapped[bool | None]
    rating: Mapped[int | None]
    comment: Mapped[str | None]
    created_at: Mapped[datetime] = mapped_column(
        default=lambda: datetime.now(timezone.utc))


Base.metadata.create_all(engine)


def save_item(item: ClothingItem, image: bytes, user_id: int = 1) -> int:
    """image is the processed JPEG; it is stored under the user's own folder."""
    key = f"users/{user_id}/{uuid.uuid4().hex}.jpg"
    store.put(key, image)
    row = Item(user_id=user_id, image_path=key, category=item.category,
               attributes=item.model_dump(mode="json"))
    with Session(engine) as s:
        s.add(row)
        s.commit()
        return row.id


def fix_item(item_id: int, changes: dict, user_id: int = 1) -> dict:
    """Apply user corrections, validated against the taxonomy."""
    with Session(engine) as s:
        row = s.get(Item, item_id)
        if row is None or row.user_id != user_id:
            raise ValueError("item not found")
        item = ClothingItem.model_validate({**row.attributes, **changes})
        row.attributes = item.model_dump(mode="json")
        row.category = item.category
        s.commit()
        return row.attributes


def list_items(user_id: int = 1) -> list[Item]:
    with Session(engine) as s:
        return list(s.scalars(select(Item).where(Item.user_id == user_id)))


def save_outfit(item_ids: list, occasion: str, weather: dict,
                user_id: int = 1) -> int:
    row = WearHistory(user_id=user_id, item_ids=item_ids,
                      occasion=occasion, weather=weather)
    with Session(engine) as s:
        s.add(row)
        s.commit()
        return row.id


def recent_history(user_id: int = 1, limit: int = 15) -> list[WearHistory]:
    query = (select(WearHistory).where(WearHistory.user_id == user_id)
             .order_by(WearHistory.id.desc()).limit(limit))
    with Session(engine) as s:
        return list(s.scalars(query))


def add_feedback(outfit_id: int, accepted: bool, rating: int | None,
                 comment: str | None, user_id: int = 1) -> None:
    with Session(engine) as s:
        row = s.get(WearHistory, outfit_id)
        if row is None or row.user_id != user_id:
            raise ValueError("outfit not found")
        row.accepted, row.rating, row.comment = accepted, rating, comment
        s.commit()


if __name__ == "__main__":
    command, *args = sys.argv[1:] or ["list"]
    if command == "add":
        from app.vision import classify_bytes, prepare_image
        image = prepare_image(args[0])
        result = classify_bytes(image, " ".join(args[1:]))
        if result.item is None:
            sys.exit(f"Not saved: {result.status.value}")
        print("Saved item", save_item(result.item, image))
    elif command == "fix":
        print(fix_item(int(args[0]), dict(a.split("=", 1) for a in args[1:])))
    else:
        for row in list_items():
            a = row.attributes
            print(row.id, row.category, a["name"], a["fabric"], a["rain_friendly"])