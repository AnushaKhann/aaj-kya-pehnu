"""FastAPI app. Run: uvicorn app.main:app --reload"""
import tempfile
from pathlib import Path

import httpx
from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, RedirectResponse
from google.genai import errors
from PIL import UnidentifiedImageError
from pydantic import BaseModel, Field, ValidationError

from app.auth import current_user
from app.auth import router as auth_router
from app.edit import router as edit_router
from app.database import (add_feedback, fix_item, list_items, save_item,
                          save_outfit)
from app.stylist import recommend
from app.taxonomy import Gender, Occasion
from app.weather import get_weather
from app.vision import classify

app = FastAPI(title="Aaj Kya Pehnu")
app.include_router(auth_router)
app.include_router(edit_router)
MAX_BYTES = 10 * 1024 * 1024
ALLOWED = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}


# Plain "def" lets FastAPI run the slow LLM call in a worker thread.
@app.post("/items", status_code=201)
def add_item(image: UploadFile = File(...), notes: str = Form("", max_length=300),
             user: int = Depends(current_user)):
    suffix = ALLOWED.get(image.content_type)
    if suffix is None:
        raise HTTPException(415, "Upload a JPG, PNG or WebP image")
    data = image.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Image must be under 10 MB")

    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / f"upload{suffix}"
        path.write_bytes(data)
        try:
            result = classify(str(path), notes)
        except UnidentifiedImageError:
            raise HTTPException(400, "That file is not a readable image")
        except errors.APIError:
            raise HTTPException(503, "Classifier unavailable, try again shortly")
        except ValidationError:
            raise HTTPException(502, "Classifier returned an invalid answer")
        if result.item is None:
            raise HTTPException(422, f"Not saved: {result.status.value}")
        item_id = save_item(result.item, str(path), user)

    return {"id": item_id, "category": result.item.category,
            "attributes": result.item.model_dump(mode="json")}


@app.get("/items")
def get_items(user: int = Depends(current_user)):
    return [{"id": r.id, "category": r.category, "image_path": r.image_path,
             "attributes": r.attributes} for r in list_items(user)]


@app.patch("/items/{item_id}")
def update_item(item_id: int, changes: dict,
                user: int = Depends(current_user)):
    try:
        return fix_item(item_id, changes, user)
    except ValidationError as e:
        raise HTTPException(422, e.errors(include_url=False, include_context=False))
    except ValueError:
        raise HTTPException(404, "Item not found")


class OutfitRequest(BaseModel):
    occasion: Occasion
    city: str = "Delhi"
    wardrobe: Gender = Gender.womenswear
    mood: str = Field("", max_length=300)
    feels_like_c: float | None = None  # set this to skip live weather
    raining: bool = False


class Feedback(BaseModel):
    accepted: bool
    rating: int | None = Field(None, ge=1, le=5)
    comment: str | None = Field(None, max_length=300)


@app.post("/recommend")
def get_outfit(req: OutfitRequest, user: int = Depends(current_user)):
    if req.feels_like_c is not None:
        weather = {"feels_like_c": req.feels_like_c, "raining": req.raining}
    else:
        try:
            weather = get_weather(req.city)
        except ValueError as e:
            raise HTTPException(404, str(e))
        except httpx.HTTPError:
            raise HTTPException(503, "Weather unavailable, send feels_like_c")
    try:
        outfit = recommend(req.occasion.value, weather, req.wardrobe.value,
                           req.mood, user)
    except ValidationError:
        raise HTTPException(502, "Stylist returned an invalid answer")
    except ValueError as e:
        raise HTTPException(422, str(e))
    except (errors.APIError, RuntimeError):
        raise HTTPException(503, "Stylist unavailable, try again shortly")
    outfit_id = save_outfit(outfit["item_ids"], req.occasion.value, weather,
                            user)
    return {"outfit_id": outfit_id, "weather": weather, **outfit}


@app.post("/outfits/{outfit_id}/feedback")
def feedback(outfit_id: int, body: Feedback,
             user: int = Depends(current_user)):
    try:
        add_feedback(outfit_id, body.accepted, body.rating, body.comment, user)
    except ValueError:
        raise HTTPException(404, "Outfit not found")
    return {"saved": True}


@app.get("/", include_in_schema=False)
def home():
    return RedirectResponse("/docs")


# only the owner can see a photo
@app.get("/images/{name}")
def get_image(name: str, user: int = Depends(current_user)):
    path = str(Path("data/images") / name)
    if not any(r.image_path == path for r in list_items(user)):
        raise HTTPException(404, "Image not found")
    return FileResponse(path)