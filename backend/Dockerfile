FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    OAC_DB_PATH=/data/oac.db

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY oac ./oac

# The SQLite database lives on a mounted volume so it survives redeploys.
# On first boot with an empty volume the scheduler backfills every season (~5 min).
VOLUME ["/data"]
EXPOSE 8000

# One worker: the background scheduler must run exactly once.
CMD ["sh", "-c", "uvicorn oac.api:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1"]
