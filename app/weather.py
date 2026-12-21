"""Live weather from Open-Meteo (free for non-commercial use, no key)."""
import httpx


def get_weather(city: str) -> dict:
    with httpx.Client(timeout=10) as client:
        r = client.get("https://geocoding-api.open-meteo.com/v1/search",
                       params={"name": city, "count": 1})
        r.raise_for_status()
        places = r.json().get("results")
        if not places:
            raise ValueError(f"City not found: {city}")
        r = client.get("https://api.open-meteo.com/v1/forecast", params={
            "latitude": places[0]["latitude"],
            "longitude": places[0]["longitude"],
            "current": "apparent_temperature,relative_humidity_2m,precipitation",
        })
        r.raise_for_status()
        now = r.json()["current"]
    return {"feels_like_c": now["apparent_temperature"],
            "humidity": now["relative_humidity_2m"],
            "raining": now["precipitation"] > 0}