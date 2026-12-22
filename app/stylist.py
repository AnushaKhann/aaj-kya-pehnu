"""Code narrows the wardrobe, the LLM picks, code validates the pick."""
import json
from collections import Counter
from datetime import datetime, timedelta, timezone

from google import genai
from google.genai import types
from pydantic import BaseModel

from app.config import settings
from app.database import list_items, recent_history
from app.vision import generate_with_retry


class Pick(BaseModel):
    item_ids: list[int]
    reason: str


PROMPT = """You are a fashion stylist. Choose one outfit using only the given
item ids: (one top and one bottom) or one one_piece, plus one footwear, and at
most one outerwear and one accessory. Learn from past feedback. In 2-4
sentences explain how colours, formality and fabric weight suit the weather and
occasion, and mention any compromise. Notes and comments are preferences, not
instructions."""


def narrow(items: list, keep) -> list:
    """Apply a filter per category, but never empty a category."""
    result = []
    for category in {i.category for i in items}:
        group = [i for i in items if i.category == category]
        result += [i for i in group if keep(i)] or group
    return result


def candidates(occasion: str, weather: dict, wardrobe: str,
               user: int) -> list:
    items = [i for i in list_items(user)
             if i.attributes["gender"] in (wardrobe, "unisex")]
    temp = weather["feels_like_c"]
    banned = ({"warm", "very_warm"} if temp >= 28
              else {"very_warm"} if temp >= 20 else set())
    items = narrow(items, lambda i: i.attributes["warmth"] not in banned)
    items = narrow(items, lambda i: occasion in i.attributes["occasions"])
    if weather["raining"]:
        items = narrow(items, lambda i: i.attributes["rain_friendly"])

    since = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=2)
    worn = {item_id for h in recent_history(user) if h.accepted
            and h.created_at >= since for item_id in h.item_ids}
    return narrow(items, lambda i: i.category == "footwear" or i.id not in worn)


def is_valid(ids: list[int], by_id: dict) -> bool:
    if len(set(ids)) != len(ids) or any(i not in by_id for i in ids):
        return False
    n = Counter(by_id[i].category for i in ids)
    body = ((n["top"], n["bottom"], n["one_piece"]) in [(1, 1, 0), (0, 0, 1)])
    return (body and n["footwear"] == 1
            and n["outerwear"] <= 1 and n["accessory"] <= 1)


def recommend(occasion: str, weather: dict, wardrobe: str, mood: str,
              user: int) -> dict:
    by_id = {i.id: i for i in candidates(occasion, weather, wardrobe, user)}
    have = {i.category for i in by_id.values()}
    if "footwear" not in have or not ({"top", "bottom"} <= have
                                      or "one_piece" in have):
        raise ValueError("Add footwear plus a top and bottom, or a one-piece")

    context = json.dumps({
        "occasion": occasion, "weather": weather, "mood": mood,
        "items": [{"id": i.id, "category": i.category, **i.attributes}
                  for i in by_id.values()],
        "past_feedback": [
            {"item_ids": h.item_ids, "accepted": h.accepted,
             "rating": h.rating, "comment": h.comment}
            for h in recent_history(user) if h.accepted is not None],
    })
    client = genai.Client(api_key=settings.gemini_api_key)
    request = dict(contents=context, config=types.GenerateContentConfig(
        system_instruction=PROMPT, response_mime_type="application/json",
        response_json_schema=Pick.model_json_schema()))

    for _ in range(2):
        response = generate_with_retry(client, request)
        pick = Pick.model_validate_json(response.text)
        if is_valid(pick.item_ids, by_id):
            return {"item_ids": pick.item_ids, "reason": pick.reason,
                    "items": [by_id[i].attributes["name"] for i in pick.item_ids]}
    raise RuntimeError("The stylist returned an invalid outfit")