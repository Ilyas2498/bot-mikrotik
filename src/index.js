require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const TelegramBot = require('node-telegram-bot-api');
const logger = require('./logger');
const routes = require('./routes');

const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const WEBHOOK_URL = process.env.WEBHOOK_URL;
const PORT = Number(process.env.PORT || 3000);

if (!TOKEN) {
  logger.error('Missing TELEGRAM_BOT_TOKEN in .env');
  process.exit(1);
}
if (!WEBHOOK_URL) {
  logger.error('Missing WEBHOOK_URL in .env');
  process.exit(1);
}

// create bot (no polling)
const bot = new TelegramBot(TOKEN, { polling: false });

// Express app
const app = express();
app.use(bodyParser.json());

// attach bot instance to routes
app.post('/webhook', async (req, res) => {
  try {
    await routes.handleUpdate(bot, req.body);
    res.sendStatus(200);
  } catch (err) {
    logger.error({ err }, 'Error processing webhook');
    res.sendStatus(500);
  }
});

// health
app.get('/health', (req, res) => res.json({ ok: true }));

// start server and set webhook
app.listen(PORT, async () => {
  logger.info(`Server listening on port ${PORT}`);
  try {
    await bot.setWebHook(WEBHOOK_URL);
    logger.info({ webhook: WEBHOOK_URL }, 'Webhook set to Telegram');
  } catch (err) {
    logger.error({ err }, 'Failed to set webhook - ensure URL is reachable and token is correct');
  }
});

// expose bot to other modules
module.exports = bot;
