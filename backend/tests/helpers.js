const express = require('express');
const http = require('http');
const cors = require('cors');
const { Server } = require('socket.io');
const { adminAuth } = require('../src/middleware/adminAuth');
const quizzesRouter = require('../src/routes/quizzes');
const sessionsRouter = require('../src/routes/sessions');
const registerSocketHandlers = require('../src/socket/handlers');

function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json());
  app.post('/api/admin/verify', adminAuth, (_req, res) => res.json({ ok: true }));
  app.use('/api/admin', quizzesRouter);
  app.use('/api/sessions', sessionsRouter);
  app.get('/health', (_req, res) => res.json({ ok: true }));
  return app;
}

function createServer() {
  const app = createApp();
  const server = http.createServer(app);
  const io = new Server(server, { cors: { origin: '*' } });
  registerSocketHandlers(io);
  return { app, server };
}

module.exports = { createApp, createServer };
