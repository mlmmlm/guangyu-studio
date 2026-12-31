import asyncio
from guangyu_api import make_api
from guangyu_gpu import generate, load


async def infer(*args):
    return await asyncio.to_thread(generate, *args)


app = make_api(infer)


if __name__ == "__main__":
    import uvicorn
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--desktop", action="store_true", help="Use the local model folder selected in Guangyu")
    args = parser.parse_args()
    if args.desktop:
        import os
        import json
        from pathlib import Path
        prefs = Path.home() / ".guangyu" / "nvidia.json"
        if args.host != "127.0.0.1":
            parser.error("--desktop requires the loopback address")
        if prefs.exists():
            folder = Path(json.loads(prefs.read_text(encoding="utf-8"))["folder"])
            if not folder.is_absolute() or not (folder / "model_index.json").is_file():
                parser.error("Selected model unavailable. Check the disk and folder in Guangyu.")
            os.environ["GUANGYU_MODEL"] = str(folder)
    load()
    uvicorn.run(app, host=args.host, port=args.port, access_log=False, limit_concurrency=12)
