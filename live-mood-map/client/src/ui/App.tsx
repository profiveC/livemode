import React, { useEffect, useMemo, useRef, useState } from 'react';
import L, { LatLngExpression } from 'leaflet';
import { io, Socket } from 'socket.io-client';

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

const EMOJI_BY_MOOD: Record<Mood, string> = {
  joy: '😀',
  sad: '😔',
  angry: '😡',
  surprised: '😱',
  love: '😍',
  sleepy: '😴'
};

const COLOR_BY_MOOD: Record<Mood, string> = {
  joy: '#ffcc00',
  sad: '#4a90e2',
  angry: '#ff3b30',
  surprised: '#9b59b6',
  love: '#ff2d55',
  sleepy: '#8e8e93'
};

function bucketCoord(value: number, size = 0.25): number {
  return Math.round(value / size) * size;
}

export const App: React.FC = () => {
  const mapRef = useRef<L.Map | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const [moods, setMoods] = useState<MoodEvent[]>([]);
  const [selectedMood, setSelectedMood] = useState<Mood>('joy');
  const [now, setNow] = useState<number>(Date.now());
  const [timeWindowHours, setTimeWindowHours] = useState<number>(24);

  const serverUrl = (import.meta as any).env.VITE_SERVER_URL || window.location.origin.replace(':5173', ':4000');

  useEffect(() => {
    const map = L.map('map', {
      worldCopyJump: true
    }).setView([20, 0], 2);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);

    mapRef.current = map;
    return () => map.remove();
  }, []);

  useEffect(() => {
    const socket = io(serverUrl, { transports: ['websocket'] });
    socketRef.current = socket;
    socket.on('connect', () => {});
    socket.on('mood:new', (evt: MoodEvent) => {
      setMoods((prev) => [...prev, evt]);
      drawPulse(evt);
    });
    // initial history
    fetch(`${serverUrl}/api/moods?hours=${timeWindowHours}`)
      .then((r) => r.json())
      .then((data: MoodEvent[]) => {
        setMoods(data);
      })
      .catch(() => {});
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(timer);
      socket.disconnect();
    };
  }, [serverUrl]);

  useEffect(() => {
    // Redraw aggregates on time window change
    drawAggregates();
  }, [moods, timeWindowHours, now]);

  function withinWindow(evt: MoodEvent): boolean {
    const windowMs = timeWindowHours * 60 * 60 * 1000;
    return now - evt.createdAt <= windowMs;
  }

  function drawAggregates(): void {
    const map = mapRef.current;
    if (!map) return;
    // Clear previous heat/group layers
    map.eachLayer((layer) => {
      // keep base tile layer
      // @ts-ignore
      if (layer.getAttribution && layer.getAttribution()) return;
      // @ts-ignore
      if (layer._url) return; // tile layer
      map.removeLayer(layer);
    });

    const recent = moods.filter(withinWindow);
    const buckets = new Map<string, { lat: number; lng: number; counts: Record<Mood, number> }>();
    for (const m of recent) {
      const key = `${m.bucketLat.toFixed(2)},${m.bucketLng.toFixed(2)}`;
      if (!buckets.has(key)) {
        buckets.set(key, {
          lat: m.bucketLat,
          lng: m.bucketLng,
          counts: { joy: 0, sad: 0, angry: 0, surprised: 0, love: 0, sleepy: 0 }
        });
      }
      buckets.get(key)!.counts[m.mood]++;
    }

    for (const [, bucket] of buckets) {
      const total = Object.values(bucket.counts).reduce((a, b) => a + b, 0) || 1;
      // compute blended color naive by weighted average in RGB
      const color = blendColor(bucket.counts, total);
      L.circle([bucket.lat, bucket.lng] as LatLngExpression, {
        radius: 50000,
        color,
        fillColor: color,
        fillOpacity: 0.35,
        weight: 1
      }).addTo(map);
    }
  }

  function blendColor(counts: Record<Mood, number>, total: number): string {
    let r = 0, g = 0, b = 0;
    for (const mood of Object.keys(counts) as Mood[]) {
      const weight = counts[mood] / total;
      const hex = COLOR_BY_MOOD[mood].replace('#', '');
      const rr = parseInt(hex.substring(0, 2), 16);
      const gg = parseInt(hex.substring(2, 4), 16);
      const bb = parseInt(hex.substring(4, 6), 16);
      r += rr * weight;
      g += gg * weight;
      b += bb * weight;
    }
    const toHex = (v: number) => Math.round(v).toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }

  function drawPulse(evt: MoodEvent): void {
    const map = mapRef.current;
    if (!map) return;
    const latlng: LatLngExpression = [evt.lat, evt.lng];
    const color = COLOR_BY_MOOD[evt.mood];
    const circle = L.circle(latlng, {
      radius: 1000,
      color,
      fillColor: color,
      fillOpacity: 0.6,
      weight: 2
    }).addTo(map);

    let radius = 1000;
    const maxRadius = 120000;
    const interval = setInterval(() => {
      radius += 4000;
      const opacity = Math.max(0, 0.6 - radius / maxRadius);
      circle.setRadius(radius);
      circle.setStyle({ fillOpacity: opacity, opacity });
      if (radius >= maxRadius) {
        clearInterval(interval);
        map.removeLayer(circle);
      }
    }, 30);
  }

  async function sendMood(): Promise<void> {
    const coords = await getGeolocation();
    if (!coords) return;
    const { latitude, longitude } = coords;
    const body = {
      mood: selectedMood,
      lat: latitude,
      lng: longitude
    };
    await fetch(`${serverUrl}/api/moods`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
  }

  return (
    <div style={{ height: '100%', width: '100%', display: 'grid', gridTemplateRows: 'auto 1fr auto' }}>
      <header style={{ padding: '8px 12px', display: 'flex', gap: 8, alignItems: 'center' }}>
        <strong>Live Mood Map</strong>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          {(Object.keys(EMOJI_BY_MOOD) as Mood[]).map((m) => (
            <button
              key={m}
              onClick={() => setSelectedMood(m)}
              style={{
                padding: '6px 10px',
                borderRadius: 8,
                border: selectedMood === m ? '2px solid #333' : '1px solid #ccc',
                background: '#fff',
                cursor: 'pointer'
              }}
              title={m}
            >
              {EMOJI_BY_MOOD[m]}
            </button>
          ))}
          <button onClick={sendMood} style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #ccc', background: '#0ea5e9', color: '#fff' }}>
            Send
          </button>
        </div>
      </header>
      <div id="map" />
      <footer style={{ padding: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
        <span>Past hours:</span>
        <input
          type="range"
          min={1}
          max={24}
          value={timeWindowHours}
          onChange={(e) => setTimeWindowHours(Number(e.target.value))}
        />
        <span>{timeWindowHours}h</span>
      </footer>
    </div>
  );
};

function getGeolocation(): Promise<GeolocationCoordinates | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve(pos.coords),
      () => resolve({ latitude: 0, longitude: 0, accuracy: 1000, altitude: null, altitudeAccuracy: null, heading: null, speed: null } as any),
      { enableHighAccuracy: false, timeout: 5000 }
    );
  });
}

