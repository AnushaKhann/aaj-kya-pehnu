"""Remove photo backgrounds. Run on your own computer, not on the server:
it needs about 4 GB of free memory.

    python -m app.cutouts          every item without a cut-out
    python -m app.cutouts 3 7      only these item ids
    python -m app.cutouts undo 3   go back to the original photo
"""
import io
import sys

from PIL import Image
from rembg import new_session, remove
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import Item, engine
from app.storage import store

SUFFIX = ".cut.webp"
GARMENT_PART = {"top": "upper", "outerwear": "upper", "bottom": "lower",
                "one_piece": "full"}
sessions = {}


def cut(data: bytes, category: str) -> bytes | None:
    part = GARMENT_PART.get(category)
    # a clothing model removes the wearer too; other things use a general one
    model = "u2net_cloth_seg" if part else "isnet-general-use"
    sessions.setdefault(model, new_session(model))
    photo = Image.open(io.BytesIO(data)).convert("RGB")
    options = {"cloth_category": part} if part else {}
    result = remove(photo, session=sessions[model], **options).convert("RGBA")
    box = result.getchannel("A").point(lambda a: 255 if a > 40 else 0).getbbox()
    if not box or (box[2] - box[0]) * (box[3] - box[1]) < 0.03 * photo.width * photo.height:
        return None  # almost nothing left: keep the original
    out = io.BytesIO()
    result.crop(box).save(out, "WEBP", quality=88)
    return out.getvalue()


def main(args: list[str]) -> None:
    undo = args[:1] == ["undo"]
    ids = [int(a) for a in (args[1:] if undo else args)]
    if undo and not ids:
        sys.exit("Say which items: python -m app.cutouts undo 3")
    with Session(engine) as s:
        query = select(Item).order_by(Item.id)
        if ids:
            query = query.where(Item.id.in_(ids))
        for row in s.scalars(query).all():
            key, name = row.image_path, row.attributes["name"]
            done = key.endswith(SUFFIX)
            if undo:
                if done:
                    row.image_path = key.removesuffix(SUFFIX)
                    s.commit()
                    store.delete(key)
                    print(row.id, "restored:", name)
                continue
            if done:
                continue
            try:
                result = cut(store.read(key), row.category)
                if result is None:
                    print(row.id, "skipped, garment not found:", name)
                    continue
                store.put(key + SUFFIX, result)
                row.image_path = key + SUFFIX
                s.commit()
                print(row.id, "done:", name)
            except Exception as error:  # one bad photo shouldn't stop the rest
                s.rollback()
                print(row.id, "failed:", name, "-", error)


if __name__ == "__main__":
    main(sys.argv[1:])