import os
import secrets
from typing import List
from dotenv import load_dotenv

load_dotenv()


class Settings:
    APP_NAME: str = "CityVerse AI - Smart City Intelligence & Emergency Response Platform"
    VERSION: str = "2.0.0"
    ENV: str = os.getenv("ENV", "development")

    # Security & Auth
    JWT_SECRET_KEY: str = os.getenv("JWT_SECRET_KEY") or secrets.token_urlsafe(48)
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30"))
    REFRESH_TOKEN_EXPIRE_DAYS: int = int(os.getenv("REFRESH_TOKEN_EXPIRE_DAYS", "7"))

    # CORS
    ALLOWED_ORIGINS: List[str] = [
        o.strip()
        for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
        if o.strip()
    ]

    # Database
    DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite:///./cityverse.db")

    # AI Providers
    GROQ_API_KEY: str = os.getenv("GROQ_API_KEY", "")
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "")
    OPENAI_API_KEY: str = os.getenv("OPENAI_API_KEY", "")
    LANGSMITH_API_KEY: str = os.getenv("LANGCHAIN_API_KEY", "")

    # Optional External Geospatial / Environmental Keys
    OPENWEATHER_API_KEY: str = os.getenv("OPENWEATHER_API_KEY", "")
    OPENAQ_API_KEY: str = os.getenv("OPENAQ_API_KEY", "")
    NASA_FIRMS_KEY: str = os.getenv("NASA_FIRMS_KEY", "")
    TOMTOM_API_KEY: str = os.getenv("TOMTOM_API_KEY", "")
    HERE_API_KEY: str = os.getenv("HERE_API_KEY", "")

    # Optional Default City (None means require client GPS or explicit user selection)
    DEFAULT_CITY: str = os.getenv("DEFAULT_CITY", "")
    CITY_LAT: float | None = float(os.getenv("CITY_LAT")) if os.getenv("CITY_LAT") else None
    CITY_LON: float | None = float(os.getenv("CITY_LON")) if os.getenv("CITY_LON") else None


settings = Settings()
