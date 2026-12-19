FROM python:3.12-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .
RUN mkdir -p static && \
    for f in index.html style.css game.js tracks.js; do \
        if [ -f "$f" ] && [ ! -f "static/$f" ]; then mv "$f" "static/$f"; fi; \
    done

EXPOSE 8000

CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]
