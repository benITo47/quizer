require('dotenv').config();
const http = require('http');
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');

const quizzesRouter = require('./routes/quizzes');
const sessionsRouter = require('./routes/sessions');
const registerSocketHandlers = require('./socket/handlers');

const app = express();
const corsOrigin = process.env.FRONTEND_URL || '*';
app.use(cors({ origin: corsOrigin }));
app.use(express.json());

// Key verification endpoint (used by admin login form)
const { adminAuth } = require('./middleware/adminAuth');
app.post('/api/admin/verify', adminAuth, (_req, res) => res.json({ ok: true }));

app.use('/api/admin', quizzesRouter);
app.use('/api/sessions', sessionsRouter);

app.get('/health', (_req, res) => res.json({ ok: true }));

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: corsOrigin }
});

registerSocketHandlers(io);

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`Quizer backend running on port ${PORT}`);
});
