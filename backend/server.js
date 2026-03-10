require('dotenv').config();
const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const mongoose = require('mongoose');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');
const axios = require('axios');
const FormData = require('form-data');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(cors());
app.use(express.json());
app.use(express.static('../frontend'));

const PORT = process.env.PORT || 3001;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/live-caption-ai';
const PYTHON_SERVICE_URL = process.env.PYTHON_SERVICE_URL || 'http://localhost:8000';

// ── MongoDB Schema ──────────────────────────────────────────────
mongoose.connect(MONGODB_URI).then(() => {
  console.log('✅ MongoDB connected');
}).catch(err => {
  console.warn('⚠️  MongoDB not available – running without persistence:', err.message);
});

const CaptionSchema = new mongoose.Schema({
  sessionId: { type: String, required: true, index: true },
  text: { type: String, required: true },
  timestamp: { type: Date, default: Date.now },
  confidence: { type: Number, default: 1.0 }
});

const TranscriptSchema = new mongoose.Schema({
  sessionId: { type: String, required: true, unique: true },
  title: { type: String, default: 'Untitled Session' },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
  duration: { type: Number, default: 0 },
  wordCount: { type: Number, default: 0 }
});

const Caption = mongoose.model('Caption', CaptionSchema);
const Transcript = mongoose.model('Transcript', TranscriptSchema);

// ── Active Sessions ─────────────────────────────────────────────
const activeSessions = new Map();

// ── WebSocket Handler ───────────────────────────────────────────
wss.on('connection', (ws) => {
  const sessionId = uuidv4();
  console.log(`🔌 Client connected: ${sessionId}`);

  activeSessions.set(sessionId, {
    ws,
    sessionId,
    audioBuffer: [],
    startTime: Date.now()
  });

  ws.send(JSON.stringify({ type: 'session_start', sessionId }));

  // Create transcript record
  const transcript = new Transcript({ sessionId });
  transcript.save().catch(() => {});

  ws.on('message', async (data) => {
    try {
      // Check if it's a JSON control message
      if (data instanceof Buffer && data.length < 500) {
        try {
          const msg = JSON.parse(data.toString());
          if (msg.type === 'end_session') {
            await finalizeSession(sessionId);
            return;
          }
          if (msg.type === 'ping') {
            ws.send(JSON.stringify({ type: 'pong' }));
            return;
          }
        } catch (_) { /* not JSON, treat as audio */ }
      }

      // It's audio data – send to Python service
      const session = activeSessions.get(sessionId);
      if (!session) return;

      const transcription = await sendAudioToPython(data, sessionId);
      if (transcription && transcription.text && transcription.text.trim()) {
        const captionData = {
          sessionId,
          text: transcription.text.trim(),
          timestamp: new Date(),
          confidence: transcription.confidence || 1.0
        };

        // Save to DB
        const caption = new Caption(captionData);
        caption.save().catch(() => {});

        // Send back to client
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'caption', ...captionData }));
        }
      }
    } catch (err) {
      console.error('Message handling error:', err.message);
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'error', message: 'Processing error' }));
      }
    }
  });

  ws.on('close', async () => {
    console.log(`🔌 Client disconnected: ${sessionId}`);
    await finalizeSession(sessionId);
    activeSessions.delete(sessionId);
  });

  ws.on('error', (err) => {
    console.error(`WebSocket error for ${sessionId}:`, err.message);
  });
});

async function sendAudioToPython(audioBuffer, sessionId) {
  try {
    const form = new FormData();
    form.append('audio', Buffer.from(audioBuffer), {
      filename: 'audio.webm',
      contentType: 'audio/webm'
    });
    form.append('session_id', sessionId);

    const response = await axios.post(`${PYTHON_SERVICE_URL}/transcribe`, form, {
      headers: form.getHeaders(),
      timeout: 30000
    });

    return response.data;
  } catch (err) {
    console.error('Python service error:', err.message);
    return null;
  }
}

async function finalizeSession(sessionId) {
  try {
    const captions = await Caption.find({ sessionId }).sort('timestamp');
    const wordCount = captions.reduce((sum, c) => sum + c.text.split(' ').length, 0);
    const session = activeSessions.get(sessionId);
    const duration = session ? (Date.now() - session.startTime) / 1000 : 0;

    await Transcript.updateOne(
      { sessionId },
      { updatedAt: new Date(), duration, wordCount }
    );
  } catch (_) {}
}

// ── REST API ────────────────────────────────────────────────────
// Get all transcripts
app.get('/api/transcripts', async (req, res) => {
  try {
    const transcripts = await Transcript.find().sort({ createdAt: -1 }).limit(50);
    res.json(transcripts);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get captions for a session
app.get('/api/transcripts/:sessionId', async (req, res) => {
  try {
    const { sessionId } = req.params;
    const [transcript, captions] = await Promise.all([
      Transcript.findOne({ sessionId }),
      Caption.find({ sessionId }).sort('timestamp')
    ]);
    if (!transcript) return res.status(404).json({ error: 'Session not found' });
    res.json({ transcript, captions });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Save manual caption (for testing without Python service)
app.post('/api/captions', async (req, res) => {
  try {
    const { sessionId, text, confidence } = req.body;
    const caption = new Caption({ sessionId, text, confidence });
    await caption.save();
    res.json(caption);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Download transcript as text
app.get('/api/transcripts/:sessionId/download', async (req, res) => {
  try {
    const { sessionId } = req.params;
    const captions = await Caption.find({ sessionId }).sort('timestamp');

    const lines = captions.map(c => {
      const ts = new Date(c.timestamp).toLocaleTimeString();
      return `[${ts}] ${c.text}`;
    });

    const content = `Live Caption AI - Transcript\nSession: ${sessionId}\nDate: ${new Date().toLocaleString()}\n${'─'.repeat(50)}\n\n${lines.join('\n')}`;

    res.setHeader('Content-Type', 'text/plain');
    res.setHeader('Content-Disposition', `attachment; filename="transcript-${sessionId.slice(0,8)}.txt"`);
    res.send(content);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    mongodb: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    activeSessions: activeSessions.size
  });
});

server.listen(PORT, () => {
  console.log(`🚀 Backend server running on http://localhost:${PORT}`);
  console.log(`🔌 WebSocket server ready`);
});
