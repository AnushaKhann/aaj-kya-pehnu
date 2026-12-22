"""Send a clothing photo to the vision LLM and get back the taxonomy."""
import io
import sys
import time

import httpx

from google import genai
from google.genai import errors, types
from PIL import Image, ImageOps, UnidentifiedImageError
from pillow_heif import register_heif_opener

from app.config import settings
from app.taxonomy import SYSTEM_PROMPT, ClassificationResult


register_heif_opener()  # lets Pillow read iPhone HEIC photos
Image.MAX_IMAGE_PIXELS = 60_000_000  # refuse "decompression bomb" images
ALLOWED_FORMATS = {"JPEG", "MPO", "PNG", "WEBP", "HEIF"}


def prepare_image(source) -> bytes:
    """Fix rotation, shrink and convert to JPEG. Re-encoding also strips
    EXIF data such as the GPS location of the photo."""
    opened = Image.open(source)
    if opened.format not in ALLOWED_FORMATS:  # judged by content, not file name
        raise UnidentifiedImageError("unsupported image type")
    img = ImageOps.exif_transpose(opened).convert("RGB")
    img.thumbnail((1280, 1280))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=85)
    return buf.getvalue()


def generate_with_retry(client: genai.Client, request: dict):
    """Try the main model, then the fallback, when busy or rate limited."""
    last_error = None
    for model in (settings.gemini_model, settings.gemini_fallback_model):
        for attempt in range(3):
            try:
                return client.models.generate_content(model=model, **request)
            except (errors.APIError, httpx.TransportError) as e:
                code = getattr(e, "code", 503)  # timeouts count as "busy"
                if code not in (429, 500, 503, 504):
                    raise  # bad key, bad request: retrying won't help
                last_error = e
                print(f"{model} unavailable ({code}), attempt {attempt + 1}",
                      file=sys.stderr)
                if attempt < 2:
                    time.sleep(2 ** (attempt + 1))
    raise last_error


def classify_with_gemini(image: bytes, notes: str) -> ClassificationResult:
    client = genai.Client(api_key=settings.gemini_api_key,
                          http_options=types.HttpOptions(timeout=45_000))
    request = dict(
        contents=[
            types.Part.from_bytes(data=image, mime_type="image/jpeg"),
            f"User notes: {notes or 'none'}",
        ],
        config=types.GenerateContentConfig(
            system_instruction=SYSTEM_PROMPT,
            response_mime_type="application/json",
            response_json_schema=ClassificationResult.model_json_schema(),
        ),
    )
    response = generate_with_retry(client, request)
    return ClassificationResult.model_validate_json(response.text)


PROVIDERS = {"gemini": classify_with_gemini}


def classify_bytes(image: bytes, notes: str = "") -> ClassificationResult:
    return PROVIDERS[settings.llm_provider](image, notes)


def classify(path: str, notes: str = "") -> ClassificationResult:
    return classify_bytes(prepare_image(path), notes)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit('Usage: python -m app.vision <image> ["notes"]')
    result = classify(sys.argv[1], " ".join(sys.argv[2:]))
    print(result.model_dump_json(indent=2))
    if result.item:
        print("category:", result.item.category)