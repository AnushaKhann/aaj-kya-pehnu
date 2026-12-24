import httpx
import pytest
from pydantic import ValidationError

from app import llm, main, stylist
from app.config import settings
from app.taxonomy import ClassificationResult
from conftest import clothing, sign_up, upload


def test_category_comes_from_garment_type():
    assert clothing("jeans").category == "bottom"
    assert clothing("saree").category == "one_piece"


def test_values_outside_the_taxonomy_are_rejected():
    with pytest.raises(ValidationError):
        clothing(primary_color="navy-ish")


def test_non_images_and_non_clothing_are_not_saved(fake_ai):
    client = sign_up()
    assert upload(client, b"not an image").status_code == 400
    fake_ai["result"] = ClassificationResult(status="not_clothing", item=None)
    assert upload(client).status_code == 422
    assert client.get("/items").json() == []


def test_daily_upload_limit(fake_ai, monkeypatch):
    monkeypatch.setattr(main, "DAILY_LIMIT", 1)
    client = sign_up()
    assert upload(client).status_code == 201
    assert upload(client).status_code == 429


@pytest.mark.parametrize("pick, status", [
    (["shirt", "jeans", "heels"], 200),
    (["shirt", "heels"], 503),  # no bottom: the code must refuse the AI's answer
])
def test_outfit_is_validated(fake_ai, monkeypatch, pick, status):
    client = sign_up()
    ids = {}
    for garment in ["shirt", "jeans", "heels"]:
        fake_ai["result"] = ClassificationResult(status="ok", item=clothing(garment))
        ids[garment] = upload(client).json()["id"]
    monkeypatch.setattr(stylist, "run_json", lambda *a, **k: stylist.Pick(
        item_ids=[ids[g] for g in pick], reason="test"))
    reply = client.post("/recommend", json={"occasion": "college", "feels_like_c": 22})
    assert reply.status_code == status


def test_provider_fallback_and_unlisted_keys(monkeypatch):
    calls = []

    def provider(name):
        def run(*args):
            calls.append(name)
            if name == "gemini":
                raise httpx.ConnectError("down")
            return "answer"
        return run

    monkeypatch.setattr(llm, "build", provider)
    monkeypatch.setattr(settings, "llm_providers", "gemini,groq")
    assert llm.run_json("system", "text", ClassificationResult) == "answer"
    assert calls == ["gemini", "groq"]  # "openai" is never touched unless listed
