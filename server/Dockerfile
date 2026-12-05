FROM python:3.11-slim

# Install system dependencies: Tesseract OCR + Poppler (for pdf2image) + curl (for health check)
RUN apt-get update && apt-get install -y --no-install-recommends \
    tesseract-ocr \
    tesseract-ocr-eng \
    tesseract-ocr-osd \
    poppler-utils \
    libglib2.0-0 \
    libsm6 \
    libxext6 \
    libxrender-dev \
    libgomp1 \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Pin paths so the engine never needs to scan the filesystem
ENV TESSERACT_CMD=/usr/bin/tesseract
ENV POPPLER_PATH=/usr/bin

WORKDIR /app

# Install Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application code
COPY . .

# Create runtime directories (uploads, results, persistent data)
RUN mkdir -p uploads results data

EXPOSE 8000

# Run Alembic migrations then start uvicorn.
# `alembic upgrade head` is idempotent: it stamps the existing schema on first
# run and applies any pending revisions on subsequent runs.
# start.sh honours $PORT (Render) and EMBED_WORKER=1 (single-container worker).
CMD ["sh", "start.sh"]
