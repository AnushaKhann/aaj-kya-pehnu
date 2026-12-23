"""Production entry point: one server for the API (under /api) and the website.
Run: uvicorn app.site:site --host 0.0.0.0 --port $PORT"""
from pathlib import Path

from fastapi import FastAPI
from starlette.exceptions import HTTPException
from fastapi.staticfiles import StaticFiles

from app.main import app as api

DIST = Path("frontend/dist")


class Website(StaticFiles):
    """Serve the built site; unknown paths fall back to the single page."""

    async def get_response(self, path, scope):
        try:
            return await super().get_response(path, scope)
        except HTTPException as e:
            if e.status_code == 404:
                return await super().get_response("index.html", scope)
            raise


site = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
site.mount("/api", api)
site.mount("/", Website(directory=DIST, html=True))

CSP = ("default-src 'self'; script-src 'self'; img-src 'self' data: blob:; "
       "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
       "font-src https://fonts.gstatic.com; connect-src 'self'; "
       "frame-ancestors 'none'; base-uri 'self'; form-action 'self'")


@site.middleware("http")
async def security_headers(request, call_next):
    response = await call_next(request)
    response.headers.update({
        "Content-Security-Policy": CSP,
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "same-origin",
        "Strict-Transport-Security": "max-age=31536000"})
    return response