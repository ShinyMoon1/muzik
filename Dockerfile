FROM node:22-alpine AS web

WORKDIR /web

COPY web/package*.json ./

RUN npm ci

COPY web/ ./

RUN npm run build

FROM python:3.12-bookworm

RUN groupadd -r -g 1001 python && useradd -r -u 1001 -g python -M -s /usr/sbin/nologin python

WORKDIR /app

ENV PYTHONUNBUFFERED=1 MUZIK_DATA_DIR=/data

COPY requirements.txt ./

RUN pip install -r requirements.txt

COPY app ./app
COPY --from=web --chown=python:python /app/static ./app/static

RUN mkdir -p /data && chown python:python /data

USER python

EXPOSE 1234
VOLUME ["/data"]

CMD  ["uvicorn", "--factory", "app.main:create_app", "--host", "0.0.0.0", "--port", "1234", "--workers", "1"]