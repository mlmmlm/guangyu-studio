"""FLUX.2 Klein 4B distilled reference-image editing on an NVIDIA GPU."""
import io
import os
from functools import lru_cache
from threading import Lock
from PIL import Image

MODEL = "black-forest-labs/FLUX.2-klein-4B"
REVISION = "e7b7dc27f91deacad38e78976d1f2b499d76a294"
lock = Lock()


def download():
    from huggingface_hub import snapshot_download
    snapshot_download(MODEL, revision=REVISION, local_dir=os.environ["GUANGYU_MODEL"],
                      allow_patterns=["model_index.json", "scheduler/*", "tokenizer/*",
                                      "text_encoder/*", "transformer/*", "vae/*"])


@lru_cache(maxsize=1)
def load():
    import torch
    from diffusers import Flux2KleinPipeline
    if not torch.cuda.is_available():
        raise RuntimeError("CUDA GPU required")
    local = os.getenv("GUANGYU_MODEL")
    kwargs = {"local_files_only": True} if local else {"revision": REVISION}
    pipe = Flux2KleinPipeline.from_pretrained(
        local or MODEL, torch_dtype=torch.bfloat16, use_safetensors=True, **kwargs)
    if os.getenv("GUANGYU_OFFLOAD", "1") == "1":
        pipe.enable_model_cpu_offload()
    else:
        pipe.to("cuda")
    pipe.set_progress_bar_config(disable=True)
    return pipe


def generate(rgb, prompt, seed):
    import torch
    with lock, torch.inference_mode():
        img = Image.frombytes("RGB", (512, 512), rgb)
        result = load()(image=img, prompt=prompt, width=512, height=512, guidance_scale=1.0,
                        num_inference_steps=4, generator=torch.Generator("cpu").manual_seed(seed)).images[0]
        if result.size != (512, 512):
            raise ValueError("Unexpected image size")
        buf = io.BytesIO()
        result.convert("RGB").save(buf, format="PNG")
        return buf.getvalue()
