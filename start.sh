#!/bin/bash
# Live Caption AI - Start all services

echo "🎙 Live Caption AI - Starting Services"
echo "======================================"

# Start Python AI service in background
echo "▶ Starting Python AI Service..."
cd ai-service && python main.py &
PYTHON_PID=$!
echo "  PID: $PYTHON_PID → http://localhost:8000"

sleep 2

# Start Node.js backend in background
echo "▶ Starting Node.js Backend..."
cd ../backend && npm start &
NODE_PID=$!
echo "  PID: $NODE_PID → http://localhost:3001"

sleep 1

echo ""
echo "✅ All services running!"
echo "   Open: frontend/index.html"
echo ""
echo "Press Ctrl+C to stop all services"

# Cleanup on exit
trap "kill $PYTHON_PID $NODE_PID 2>/dev/null; echo 'Services stopped.'" EXIT
wait
