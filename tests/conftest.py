"""Tests run against a throwaway SQLite database and folder, never your real data."""
import io
import os
import tempfile

# Set before importing the app. Real environment variables beat .env, and
# running from an empty folder means .env is not even read.
os.environ.update(DATABASE_URL="sqlite:///data/test.db", STORAGE_BACKEND="local",
                  GEMINI_API_KEY="test-key", INVITE_CODE="", LLM_PROVIDERS="gemini")
os.chdir(tempfile.mkdtemp())

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import main
from app.auth import failures
from app.database import Base, engine
from app.taxonomy import ClassificationResult, ClothingItem

assert engine.dialect.name == "sqlite", "refusing to run tests on a real database"


@pytest.fixture(autouse=True)
def fresh_database():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    failures.clear()


def clothing(garment="shirt", **changes) -> ClothingItem:
    values = dict(name=garment, garment_type=garment, primary_color="blue",
                  secondary_colors=[], pattern="solid", fabric="cotton",
                  warmth="light", formality="casual", occasions=["college"],
                  gender="womenswear", rain_friendly=False, confidence="high")
    return ClothingItem(**{**values, **changes})


def photo(kind="PNG") -> bytes:
    out = io.BytesIO()
    Image.new("RGB", (40, 60), "navy").save(out, kind)
    return out.getvalue()


def sign_up(email="a@example.com") -> TestClient:
    client = TestClient(main.app)
    reply = client.post("/auth/register", json={
        "name": "A", "email": email, "password": "password123"})
    assert reply.status_code == 201
    return client


@pytest.fixture
def fake_ai(monkeypatch):
    """Stand in for the vision model: returns whatever garment the test sets."""
    answer = {"result": ClassificationResult(status="ok", item=clothing())}
    monkeypatch.setattr(main, "classify_bytes", lambda image, notes: answer["result"])
    return answer


def upload(client, data=None):
    return client.post("/items", files={"image": ("a.png", data or photo(), "image/png")})