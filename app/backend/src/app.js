const http = require('http');
const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');

const log = require('./log');
const { adminAuth } = require('./middleware/adminAuth');
const quizzesRouter = require('./routes/quizzes');
const sessionsRouter = require('./routes/sessions');
const registerSocketHandlers = require('./socket/handlers');

// The built React app. The Docker image copies it here; locally it may not exist.
const STATIC_DIR = path.resolve(process.env.STATIC_DIR || path.join(__dirname, '../public'));

function createApp() {
  const app = express();
  const corsOrigin = process.env.FRONTEND_URL || '*';
  app.use(cors({ origin: corsOrigin }));
  app.use(express.json());

  // Key verification endpoint (used by admin login form)
  app.post('/api/admin/verify', adminAuth, (_req, res) => res.json({ ok: true }));
  app.use('/api/admin', quizzesRouter);
  app.use('/api/sessions', sessionsRouter);
  app.get('/health', (_req, res) => res.json({ ok: true }));

  if (fs.existsSync(STATIC_DIR)) {
    app.use(express.static(STATIC_DIR));
    // Single-page app: every other GET returns index.html and React Router takes over.
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
      res.sendFile(path.join(STATIC_DIR, 'index.html'));
    });
  }

  // Express 5 forwards rejected promises from async routes here.
  app.use((err, req, res, _next) => {
    log.error('http_request_failed', err, { method: req.method, path: req.path });
    res.status(500).json({ error: 'Internal server error' });
  });
  return app;
}

function createServer() {
  const app = createApp();
  const server = http.createServer(app);
  const io = new Server(server, { cors: { origin: process.env.FRONTEND_URL || '*' } });
  registerSocketHandlers(io);
  return { app, server };
}

module.exports = { createApp, createServer };
