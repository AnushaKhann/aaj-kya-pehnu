"""The only module that talks to AI providers.

LLM_PROVIDERS in .env lists the providers to try, in order, for example
"gemini" or "gemini,groq". A provider is used only if it is listed AND its key
(and model) is set, so a key sitting in .env can never be spent by accident.
If one provider fails, the next is tried."""
import base64
import json
import re
import sys
import time

import httpx
from google import genai
from google.genai import errors, types
from pydantic import BaseModel, ValidationError

from app.config import settings


class ProviderError(RuntimeError):
    """No configured provider could answer."""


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


def clean_json(text: str) -> str:
    """Some models wrap their JSON in a code fence."""
    return re.sub(r"^```(?:json)?\s*|\s*```$", "", text.strip())


def gemini(system: str, text: str, schema: type[BaseModel], image: bytes | None):
    client = genai.Client(api_key=settings.gemini_api_key,
                          http_options=types.HttpOptions(timeout=45_000))
    parts = [types.Part.from_bytes(data=image, mime_type="image/jpeg")] if image else []
    request = dict(contents=parts + [text], config=types.GenerateContentConfig(
        system_instruction=system, response_mime_type="application/json",
        response_json_schema=schema.model_json_schema()))
    return schema.model_validate_json(generate_with_retry(client, request).text)


def schema_instruction(system: str, schema: type[BaseModel]) -> str:
    return (system + "\nReply with only JSON matching this JSON Schema:\n"
            + json.dumps(schema.model_json_schema()))


def openai_style(base_url: str, key: str, model: str):
    """Works for any OpenAI-compatible API: Groq, OpenAI, Cerebras, ..."""
    def run(system, text, schema, image):
        content = [{"type": "text", "text": text}]
        if image:
            data = base64.b64encode(image).decode()
            content.append({"type": "image_url",
                            "image_url": {"url": "data:image/jpeg;base64," + data}})
        reply = httpx.post(
            f"{base_url}/chat/completions", timeout=45,
            headers={"Authorization": "Bearer " + key},
            json={"model": model, "temperature": 0,
                  "response_format": {"type": "json_object"},
                  "messages": [{"role": "system",
                                "content": schema_instruction(system, schema)},
                               {"role": "user", "content": content}]})
        reply.raise_for_status()
        return schema.model_validate_json(
            clean_json(reply.json()["choices"][0]["message"]["content"]))
    return run


def anthropic_style(key: str, model: str):
    def run(system, text, schema, image):
        content = [{"type": "text", "text": text}]
        if image:
            content.insert(0, {"type": "image", "source": {
                "type": "base64", "media_type": "image/jpeg",
                "data": base64.b64encode(image).decode()}})
        reply = httpx.post(
            "https://api.anthropic.com/v1/messages", timeout=45,
            headers={"x-api-key": key, "anthropic-version": "2023-06-01"},
            json={"model": model, "max_tokens": 1500,
                  "system": schema_instruction(system, schema),
                  "messages": [{"role": "user", "content": content}]})
        reply.raise_for_status()
        return schema.model_validate_json(clean_json(reply.json()["content"][0]["text"]))
    return run


def build(name: str):
    s = settings
    if name == "gemini" and s.gemini_api_key:
        return gemini
    if name == "groq" and s.groq_api_key and s.groq_model:
        return openai_style("https://api.groq.com/openai/v1", s.groq_api_key, s.groq_model)
    if name == "openai" and s.openai_api_key and s.openai_model:
        return openai_style("https://api.openai.com/v1", s.openai_api_key, s.openai_model)
    if name == "anthropic" and s.anthropic_api_key and s.anthropic_model:
        return anthropic_style(s.anthropic_api_key, s.anthropic_model)
    return None


def run_json(system: str, text: str, schema: type[BaseModel],
             image: bytes | None = None):
    """Ask the configured providers in order; return a validated `schema`."""
    for name in (p.strip().lower() for p in settings.llm_providers.split(",")):
        run = build(name) if name else None
        if run is None:
            if name:
                print(f"Skipping provider '{name}': unknown or not configured",
                      file=sys.stderr)
            continue
        try:
            return run(system, text, schema, image)
        except (errors.APIError, httpx.HTTPError, ValidationError, ValueError,
                KeyError, IndexError) as e:
            status = getattr(getattr(e, "response", None), "status_code", "")
            print(f"Provider '{name}' failed: {type(e).__name__} {status}",
                  file=sys.stderr)
    raise ProviderError("No AI provider could answer right now")