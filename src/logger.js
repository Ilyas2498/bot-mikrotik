const pino = require('pino');
const fs = require('fs');
const path = require('path');

const logDir = path.resolve(__dirname, '..', 'logs');
if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true });

const dest = pino.destination(path.join(logDir, 'bot.log'));
const logger = pino({ level: process.env.LOG_LEVEL || 'info' }, dest);

module.exports = logger;
