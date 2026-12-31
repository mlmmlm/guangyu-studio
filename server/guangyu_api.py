"""Authenticated, bounded image editing gateway shared by CUDA and Modal."""
import asyncio
import base64
import binascii
import hmac
import io
import json
import os
import re
from fastapi import FastAPI, HTTPException, Request, Response
from PIL import Image

MAX_BODY = 3 * 1024 * 1024
SIZE = (512, 512)


def read_keys():
    keys = os.getenv("GUANGYU_KEYS", "").split(",")
    if not all(re.fullmatch(r"[a-zA-Z0-9_-]{32,128}", key) for key in keys):
        raise RuntimeError("Set GUANGYU_KEYS to comma-separated 32-128 character device keys.")
    return [("Bearer " + key).encode("ascii") for key in keys]


def decode_input(body):
    obj = json.loads(body)
    if not isinstance(obj, dict) or set(obj) != {"prompt", "seed", "image"}:
        raise ValueError()
    prompt, seed, image = obj["prompt"], obj["seed"], obj["image"]
    if not isinstance(prompt, str) or not 1 <= len(prompt.strip()) <= 1500:
        raise ValueError()
    if type(seed) is not int or not 0 <= seed < 2**32 or not isinstance(image, str):
        raise ValueError()
    raw = base64.b64decode(image, validate=True)
    with Image.open(io.BytesIO(raw), formats=("PNG",)) as source:
        if source.size != SIZE or getattr(source, "is_animated", False):
            raise ValueError()
        rgb = source.convert("RGB").tobytes()
    return rgb, prompt, seed


def make_api(infer):
    keys = read_keys()
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    # Admit one inference per worker. Reject concurrent edits rather than storing photos.
    slot = asyncio.Lock()

    @app.get("/health")
    async def health():
        return {"service": "guangyu", "model": "FLUX.2-klein-4B", "protocol": 1}

    @app.post("/v1/edit")
    async def edit(request: Request):
        auth = request.headers.get("authorization", "").encode("latin1")
        if not any([hmac.compare_digest(auth, k) for k in keys]):
            raise HTTPException(401, "Device key rejected")
        if request.headers.get("content-type", "").split(";")[0].lower() != "application/json":
            raise HTTPException(415, "Expected JSON")
        if slot.locked():
            raise HTTPException(429, "Busy", headers={"Retry-After": "5"})
        body = bytearray()
        async for chunk in request.stream():
            if len(body) + len(chunk) > MAX_BODY:
                raise HTTPException(413, "Input too large")
            body.extend(chunk)
        try:
            args = decode_input(body)
        except (ValueError, TypeError, OSError, binascii.Error, Image.DecompressionBombError, RecursionError):
            raise HTTPException(400, "Expected a single 512x512 PNG, prompt and uint32 seed") from None
        if slot.locked():
            raise HTTPException(429, "Busy")
        async with slot:
            try:
                result = await infer(*args)
            except Exception as exc:
                # Avoid retaining the prompt, device key or image in error messages.
                print("Inference failed:", type(exc).__name__, flush=True)
                raise HTTPException(503, "Generation unavailable") from None
        return Response(result, media_type="image/png", headers={"Cache-Control": "no-store"})

    return app
