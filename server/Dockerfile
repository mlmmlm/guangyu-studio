FROM pytorch/pytorch:2.8.0-cuda12.8-cudnn9-runtime
WORKDIR /opt/guangyu
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY guangyu_gpu.py guangyu_api.py serve.py ./
ENV HF_HOME=/weights HF_HUB_DISABLE_TELEMETRY=1
EXPOSE 8765
CMD ["python", "serve.py", "--host", "0.0.0.0"]
