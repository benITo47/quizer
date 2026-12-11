require('dotenv').config();
const log = require('./log');
const { createServer } = require('./app');

const { server } = createServer();
const PORT = process.env.PORT || 3001;
server.listen(PORT, () => log.info('server_started', { port: Number(PORT) }));
