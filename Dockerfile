# Stage 1: Build React + Vite + TypeScript frontend
FROM node:22-slim AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build && test -f /app/frontend/dist/index.html

# Stage 2: Python FastAPI + Biomechanics Backend serving built frontend
FROM python:3.12-slim AS runtime
WORKDIR /app/backend

# Install DejaVu Unicode fonts for Turkish characters in FPDF2 PDF reports
RUN apt-get update && apt-get install -y --no-install-recommends \
    fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ ./
COPY --from=frontend-builder /app/frontend/dist /app/backend/static
COPY --from=frontend-builder /app/frontend/dist /app/frontend/dist

ENV PYTHONUNBUFFERED=1
ENV MIZAN_FRONTEND_DIST=/app/backend/static
EXPOSE 8000

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
