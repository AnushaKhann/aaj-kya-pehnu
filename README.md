

https://github.com/user-attachments/assets/8e547c91-bd85-4793-8cb5-73e2116a293b

# Aaj Kya Pehnu?

An AI wardrobe and stylist. Photograph your clothes, and it labels them and suggests an outfit for your plans and the weather, using only what you own.

![tests](https://github.com/AnushaKhann/aaj-kya-pehnu/actions/workflows/tests.yml/badge.svg)

| Home | Outfit suggestion | Upload |
|---|---|---|
| ![Home](docs/home.png) | ![Outfit](docs/outfit.png) | ![Upload](docs/upload.png) |

## Features

- A vision model labels each photo against a fixed taxonomy, including Indian ethnic wear.
- Outfit suggestions based on occasion, mood, live weather, recent wear and past feedback.
- Multi-photo upload (including iPhone HEIC), editing, colour filtering and search.
- Private accounts: password change, account deletion and invite-only sign-up.

## Architecture

```mermaid
flowchart LR
    U[React app] -->|cookie session| A[FastAPI]
    A --> DB[(Neon Postgres)]
    A --> S[(Supabase Storage, private)]
    A --> L[LLM provider layer]
    L --> G[Gemini]
    L -.optional.-> O[Groq / OpenAI / Anthropic]
    A --> W[Open-Meteo]
```

One Docker service on Render serves both the API (under `/api`) and the built React app.

### How an outfit is chosen

```mermaid
flowchart TD
    I["Your items"] --> F["Code filters items:<br/>wardrobe, warmth,<br/>occasion, rain,<br/>recent wear"]
    F --> M["LLM picks items<br/>and says why"]
    M --> V{"Valid<br/>outfit?"}
    V -->|Yes| R["Show and save"]
    V -->|"No, retry once"| M
```

## Design decisions

- **The model never invents data.** Labels must match Pydantic enums, the category is derived in code, and outfit picks must be real item IDs that form a complete outfit.
- **No custom model training.** A vision LLM with structured output does the classification.
- **A filter never empties a category.** With a small wardrobe, an imperfect suggestion beats none.
- **Photos stay private.** They are re-encoded (which strips location data), stored in a private bucket and served only to their owner.
- **Secrets and sessions.** Passwords use scrypt, and the database stores only a hash of each session token.

## Run it locally

You need Python 3.10+, Node 22 and a free Gemini API key.

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
echo "GEMINI_API_KEY=your_key" > .env
uvicorn app.main:app --reload
```

In a second terminal:

```bash
cd frontend && npm install && npm run dev
```

By default it uses SQLite and a local photo folder, so no other accounts are needed.

## Configuration

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL` | Main AI provider |
| `LLM_PROVIDERS` | Providers to try in order, default `gemini` |
| `DATABASE_URL` | Postgres in production |
| `STORAGE_BACKEND=s3`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Private object storage |
| `INVITE_CODE` | Required to sign up when set |
| `COOKIE_SECURE=1`, `PRODUCTION=1` | Set by the Dockerfile |

## Tests

```bash
pip install -r requirements-dev.txt
pytest
```

The tests use a temporary database and a fake model. They cover access control between users, account deletion, upload validation, outfit validation and provider fallback.

## Known limitations

- Label accuracy has not been measured yet. Fabric is the least reliable field, so every label can be edited.
- No email password reset; the operator resets passwords from the command line.
- Free hosting sleeps when idle, so the first visit is slow.
- Weather is the current reading, not a forecast. Open-Meteo's free API is for non-commercial use.
- Photos are sent to the AI provider, and free tiers may use them to improve their services.
