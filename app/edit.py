"""Delete items and list the allowed values for the edit form."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app import taxonomy as t
from app.auth import current_user
from app.database import Item, engine
from app.storage import store

router = APIRouter()


@router.get("/options")
def options():
    enums = {"garment_type": t.GarmentType, "primary_color": t.Color,
             "secondary_colors": t.Color, "pattern": t.Pattern,
             "fabric": t.Fabric, "warmth": t.Warmth, "formality": t.Formality,
             "gender": t.Gender, "occasions": t.Occasion}
    return {name: [v.value for v in enum] for name, enum in enums.items()}


@router.delete("/items/{item_id}")
def delete_item(item_id: int, user_id: int = Depends(current_user)):
    with Session(engine) as s:
        row = s.get(Item, item_id)
        if row is None or row.user_id != user_id:
            raise HTTPException(404, "Item not found")
        key = row.image_path
        s.delete(row)
        s.commit()
    store.delete(key)
    if key.endswith(".cut.webp"):  # the original photo is kept beside it
        store.delete(key.removesuffix(".cut.webp"))
    return {"deleted": item_id}