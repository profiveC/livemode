Live Mood Map — Real‑Time Global Emotion Pulse

This repo contains a minimal full‑stack scaffold for a live, crowd‑sourced mood map:

- Client: Vite + React + TypeScript + Leaflet for an interactive world map, emoji input, live pulses, and a 24h time‑lapse slider.
- Server: Node + Express + Socket.IO (TypeScript). In‑memory store for moods (swap for PostgreSQL/Prisma later). REST + WebSocket.

Quick start

1) Open two terminals.

Server

```bash
cd live-mood-map/server
npm install
npm run dev
```

Client

```bash
cd live-mood-map/client
npm install
npm run dev
```

By default, the server runs on http://localhost:4000 and the client on http://localhost:5173. The client expects `VITE_SERVER_URL` (defaults to the same origin if not set). For local dev, create `live-mood-map/client/.env` and set:

```
VITE_SERVER_URL=http://localhost:4000
```

Notes

- Data is stored in memory for now. Replace with PostgreSQL/Prisma + Redis for production.
- Region bucketing is coarse (grid rounding) to preserve privacy.
- Sentiment analysis is stubbed; integrate a model (Hugging Face/TensorFlow.js) as a next step.