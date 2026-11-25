PY ?= .venv/bin/python
PIP ?= .venv/bin/pip

.PHONY: venv install install-dev dev migrate admin test lint format web-install web-dev web-build web-test check build

venv:
	python3 -m venv .venv

install: venv
	$(PIP) install -r requirements.txt

install-dev: venv
	$(PIP) install -r requirements-dev.txt

dev:
	$(PY) -m uvicorn --factory app.main:create_app --reload --host 127.0.0.1 --port 8000

migrate:
	$(PY) -m app.cli migrate

admin:
	$(PY) -m app.cli create-admin

test:
	$(PY) -m pytest

lint:
	$(PY) -m ruff check app tests
	$(PY) -m ruff format --check app tests

format:
	$(PY) -m ruff check --fix app tests
	$(PY) -m ruff format app tests

web-install:
	cd web && npm install

web-dev:
	cd web && npm run dev

web-build:
	cd web && npm run build

web-test:
	cd web && npm test

check: lint test web-test

build: web-build
	@echo "Frontend собран в app/static. Запуск: make dev"
