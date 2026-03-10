# 🎙 Live Caption AI

Real-time AI-powered speech captioning with WebSocket streaming, MongoDB storage, and a polished dark terminal UI.

## Architecture

```
Frontend (HTML/JS) ──WebSocket──► Node.js Backend ──HTTP──► Python AI Service (Whisper)
                                      │
                                   MongoDB
```

## Prerequisites

- **Node.js** v18+
- **Python** 3.9+
- **MongoDB** (local or Atlas)
- **ffmpeg** (required by Whisper for audio conversion)

Install ffmpeg:
- macOS: `brew install ffmpeg`
- Ubuntu: `sudo apt install ffmpeg`
- Windows: https://ffmpeg.org/download.html

---

## Quick Start

### 1. Clone & Setup

```bash
git clone <repo>
cd live-caption-ai
```

### 2. Start Python AI Service

```bash
cd ai-service
pip install -r requirements.txt
python main.py
# ✅ Running on http://localhost:8000
```

> **Note:** First run will download the Whisper model (~150MB for "base").  
> You can change model size in `.env`: `WHISPER_MODEL=tiny|base|small|medium|large`

### 3. Start Node.js Backend

```bash
cd backend
cp .env.example .env        # edit if needed
npm install
npm start
# ✅ Running on http://localhost:3001
```

### 4. Open Frontend

```bash
# Simply open in browser:
open frontend/index.html

# Or serve statically:
cd frontend && npx serve .
```

---

## Configuration

### Backend `.env`
```
PORT=3001
MONGODB_URI=mongodb://localhost:27017/live-caption-ai
PYTHON_SERVICE_URL=http://localhost:8000
```

### AI Service env vars
```bash
WHISPER_MODEL=base   # tiny (fastest) | base | small | medium | large (most accurate)
```

---

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET`  | `/api/health` | Service health check |
| `GET`  | `/api/transcripts` | List all sessions |
| `GET`  | `/api/transcripts/:id` | Get captions for session |
| `GET`  | `/api/transcripts/:id/download` | Download transcript as .txt |
| `POST` | `/api/captions` | Save manual caption |
| `WS`   | `ws://localhost:3001` | WebSocket for audio streaming |

---

## WebSocket Protocol

**Client → Server:** Raw audio binary (WebM/Ogg chunks every 3 seconds)

**Server → Client messages:**
```json
{ "type": "session_start", "sessionId": "uuid" }
{ "type": "caption", "text": "...", "timestamp": "ISO", "confidence": 0.92 }
{ "type": "error", "message": "..." }
{ "type": "pong" }
```

**Client control messages:**
```json
{ "type": "end_session" }
{ "type": "ping" }
```

---

## Project Structure

```
live-caption-ai/
├── frontend/
│   └── index.html          # Single-file UI
├── backend/
│   ├── server.js           # Express + WebSocket server
│   ├── package.json
│   └── .env.example
└── ai-service/
    ├── main.py             # FastAPI + Whisper service
    └── requirements.txt
```

---

## Features

- 🎙 **Real-time captions** from microphone via WebSocket
- 🤖 **OpenAI Whisper** speech-to-text (auto language detection)
- 💾 **MongoDB** transcript persistence
- 📥 **Download** transcripts as .txt
- 📊 **Live stats** (words, lines, duration, confidence)
- 🔊 **Audio visualizer** bars
- 🕓 **Session history** sidebar
- 🌙 **Dark terminal UI** with smooth animations

---

## Troubleshooting

**"Microphone access denied"** → Allow microphone permissions in your browser

**"Cannot connect to backend"** → Make sure Node.js server is running on port 3001

**Python service slow?** → Use `WHISPER_MODEL=tiny` for faster (less accurate) transcription

**No transcriptions coming through?** → Check Python service logs; ensure ffmpeg is installed

**MongoDB not connecting?** → App still works without MongoDB, transcripts just won't persist across sessions
