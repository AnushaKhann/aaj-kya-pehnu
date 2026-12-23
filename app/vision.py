"""Send a clothing photo to the vision LLM and get back the taxonomy."""
import io
import sys

from PIL import Image, ImageOps, UnidentifiedImageError
from pillow_heif import register_heif_opener

from app.llm import run_json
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


def classify_bytes(image: bytes, notes: str = "") -> ClassificationResult:
    return run_json(SYSTEM_PROMPT, f"User notes: {notes or 'none'}",
                    ClassificationResult, image)


def classify(path: str, notes: str = "") -> ClassificationResult:
    return classify_bytes(prepare_image(path), notes)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit('Usage: python -m app.vision <image> ["notes"]')
    result = classify(sys.argv[1], " ".join(sys.argv[2:]))
    print(result.model_dump_json(indent=2))
    if result.item:
        print("category:", result.item.category)