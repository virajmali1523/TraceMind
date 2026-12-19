FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

RUN groupadd --gid 10001 tracemind && \
    useradd --uid 10001 --gid 10001 --create-home --shell /bin/false tracemind

COPY requirements-lock.txt pyproject.toml ./
RUN pip install --upgrade pip && \
    pip install -r requirements-lock.txt

COPY app ./app
RUN pip install --no-deps . && \
    chown -R tracemind:tracemind /app

USER tracemind

EXPOSE 8000

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health/live', timeout=3)"]

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
