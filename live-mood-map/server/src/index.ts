import express from 'express';
import http from 'http';
import cors from 'cors';
import { Server } from 'socket.io';
import { nanoid } from 'nanoid';

type Mood = 'joy' | 'sad' | 'angry' | 'surprised' | 'love' | 'sleepy';

type MoodEvent = {
  id: string;
  mood: Mood;
  lat: number;
  lng: number;
  bucketLat: number;
  bucketLng: number;
  createdAt: number;
};

function bucketCoord(value: number, size = 0.25): number {
  return Math.round(value / size) * size;
}

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*'
  }
});

const PORT = Number(process.env.PORT || 4000);

const events: MoodEvent[] = [];

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/moods', (req, res) => {
  const hours = Math.max(1, Math.min(24, Number(req.query.hours) || 24));
  const now = Date.now();
  const windowMs = hours * 60 * 60 * 1000;
  const recent = events.filter((e) => now - e.createdAt <= windowMs);
  res.json(recent);
});

app.post('/api/moods', (req, res) => {
  const { mood, lat, lng } = req.body || {};
  if (!mood || typeof lat !== 'number' || typeof lng !== 'number') {
    return res.status(400).json({ error: 'Invalid payload' });
  }
  const evt: MoodEvent = {
    id: nanoid(),
    mood,
    lat,
    lng,
    bucketLat: bucketCoord(lat),
    bucketLng: bucketCoord(lng),
    createdAt: Date.now()
  };
  events.push(evt);
  io.emit('mood:new', evt);
  res.status(201).json({ ok: true });
});

io.on('connection', () => {});

server.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`Live Mood Map server running on http://localhost:${PORT}`);
});

