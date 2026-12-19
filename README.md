# APEX GP — 2D Top-Down Formula 1 Racing

A browser-playable 2D Formula 1 racing game powered by **FastAPI + SQLite** and procedural **HTML5 Canvas + Web Audio API**.

## Features
- 3 circuits: **Monza Speed**, **Monaco Street**, **Silverstone Technical**
- 5 competitive AI opponents + one-click **Auto-Drive** mode (`AUTO` button or `P`)
- DRS / Turbo Boost (`Space`), drift physics, tire skid marks, dust/sparks, and 5-red-light F1 start
- Persistent Top 10 leaderboard per circuit backed by SQLite

## Run on Any Windows PC (One Click)
Double-click **`run_windows.bat`**.  
It automatically creates `.venv`, installs dependencies from `requirements.txt`, starts the server, and opens `http://127.0.0.1:8000` in your browser.

## Run Manually (Windows / macOS / Linux)
```bash
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS / Linux:
source .venv/bin/activate

pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
```
Open `http://127.0.0.1:8000` in any browser.

## Deploy Live (Public URL for Any PC / Browser)

### Option 1: Render (Recommended — Free Tier)
1. Upload this folder to a new **GitHub** repository.
2. Go to [render.com](https://render.com) → **New +** → **Blueprint** (or **Web Service**).
3. Connect your GitHub repo — Render detects `render.yaml` automatically.
4. Click **Apply / Deploy** and open the generated `https://*.onrender.com` URL on any device.

> **Note:** On free ephemeral hosting, SQLite resets whenever the service restarts. To keep leaderboard scores permanently on Render, attach a persistent disk and set the `DB_PATH` environment variable (e.g., `/var/data/f1_leaderboard.db`).

### Option 2: Docker (Any Server / PC)
```bash
docker build -t apex-gp .
docker run -p 8000:8000 apex-gp
```
Then open `http://localhost:8000`.
