# Quizer

Kahoot-style real-time quiz app. Admin creates quizzes, participants join via a 6-character code.

## Quick start (local dev — no Docker)

```bash
# Terminal 1 — backend
cd backend
ADMIN_KEY=secret node --experimental-sqlite src/index.js

# Terminal 2 — frontend (Vite proxies /api and /socket.io to :3001 automatically)
cd frontend
npm run dev
# Open http://localhost:5173
```

## Docker

```bash
cp .env.example .env
# Edit ADMIN_KEY and VITE_BACKEND_URL

docker-compose up --build
# Frontend static files: port 3000
# Backend API + WebSocket: port 3001
```

The frontend container runs `serve` (Node.js static file server) — **no nginx inside the container**. Point your own nginx at the containers.

## Hosting with your own nginx

Docker exposes:
- `3000` — frontend (static files served by `serve`)
- `3001` — backend (Express + Socket.io)

Your nginx should proxy the backend paths from the frontend's domain so the browser can reach them:

```nginx
# Frontend
location / {
    proxy_pass http://localhost:3000;
}

# Backend API
location /api/ {
    proxy_pass http://localhost:3001/api/;
}

# Socket.io (WebSocket)
location /socket.io/ {
    proxy_pass http://localhost:3001/socket.io/;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
}
```

With this setup leave `VITE_BACKEND_URL` **empty** — the frontend uses relative URLs and your nginx routes them correctly.

If the backend is on a **different domain**, set:
```
VITE_BACKEND_URL=https://api.yourhost.com
FRONTEND_URL=https://yourhost.com   # CORS
```

## Usage

1. Go to `/admin`, enter your `ADMIN_KEY`
2. Create a quiz with multiple-choice and/or open-ended questions
3. Click **Start Session** — you get a 6-character join code
4. Share the code; participants go to `/` and enter it
5. Admin: **Next Question** → participants answer → **Show Results** → leaderboard
6. Open-ended: admin reviews and marks answers correct before showing results

## Architecture

- **Backend**: Node.js 22, Express, Socket.io, built-in `node:sqlite`
- **Frontend**: React + Vite (built), served by `serve` on port 3000
- **DB**: SQLite at `/data/quizer.db` (Docker named volume)
- **Auth**: hardcoded `ADMIN_KEY` env var — no user accounts
