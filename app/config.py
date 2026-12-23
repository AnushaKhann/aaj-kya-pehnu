"""Settings loaded from .env"""
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    llm_providers: str = "gemini"  # order to try, e.g. "gemini,groq"
    gemini_api_key: str = ""
    # Optional extras. Used only if named in LLM_PROVIDERS and a model is set.
    groq_api_key: str = ""
    groq_model: str = ""
    openai_api_key: str = ""
    openai_model: str = ""
    anthropic_api_key: str = ""
    anthropic_model: str = ""
    gemini_model: str = "gemini-3.8-flash"
    database_url: str = "sqlite:///data/wardrobe.db"
    storage_backend: str = "local"  # "local" or "s3"
    s3_endpoint: str = ""
    s3_region: str = "auto"
    s3_bucket: str = ""
    s3_access_key_id: str = ""
    s3_secret_access_key: str = ""
    invite_code: str = ""  # if set, sign-up needs this code
    gemini_fallback_model: str = "gemini-3.5-flash-lite"


settings = Settings()