# Публичный деплой JIBEK Joly одним сервисом: FastAPI отдаёт API (/api/v1) и собранный фронтенд.
# Сборка из корня репозитория: docker build -t jibek-joly .
FROM node:22-alpine AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY algorithms/ algorithms/
COPY backend/ backend/
COPY data/ data/
COPY experiments/ experiments/
COPY --from=frontend /app/frontend/dist frontend/dist
EXPOSE 8000
# Render и другие платформы передают порт в переменной PORT.
CMD ["sh", "-c", "python -m uvicorn backend.app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
