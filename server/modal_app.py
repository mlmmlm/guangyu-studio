"""Run from this directory with modal deploy modal_app.py after configuring secrets."""
import modal

app = modal.App("guangyu-klein")
gate_image = (modal.Image.debian_slim(python_version="3.11")
              .pip_install("fastapi>=0.120,<1", "pillow>=11.3,<13")
              .add_local_python_source("guangyu_api"))
gpu_image = (modal.Image.debian_slim(python_version="3.11")
             .pip_install("torch==2.8.0", "torchvision==0.23.0",
                          index_url="https://download.pytorch.org/whl/cu128")
             .pip_install_from_requirements("requirements.txt")
             .env({"GUANGYU_MODEL": "/weights", "HF_HUB_DISABLE_TELEMETRY": "1"})
             .add_local_python_source("guangyu_gpu", copy=True)
             .run_commands('python -c "from guangyu_gpu import download; download()"'))


@app.function(image=gpu_image, gpu="L4", cpu=2, memory=24576, timeout=140,
              min_containers=0, max_containers=1, scaledown_window=10)
def gpu_edit(rgb, prompt, seed):
    from guangyu_gpu import generate
    return generate(rgb, prompt, seed)


# Authenticate on CPU first so invalid requests do not start a GPU.
@app.function(image=gate_image, secrets=[modal.Secret.from_name("guangyu-devices")],
              min_containers=0, max_containers=1, scaledown_window=10, timeout=145)
@modal.concurrent(max_inputs=8)
@modal.asgi_app()
def api():
    from guangyu_api import make_api

    async def infer(*args):
        return await gpu_edit.remote.aio(*args)

    return make_api(infer)
