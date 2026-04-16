const fs = require('fs');
const dotenv = require('dotenv');
dotenv.config({ path: fs.existsSync('.env') ? '.env' : '.env.example' });

module.exports = {
  lat: 48.3536,
  lon: 11.7832,
  port: 3000,
  sources: {
    brightsky: { enabled: true, pollIntervalMs: 300000 },
    meteoblue: { enabled: true, pollIntervalMs: 600000 },
    openweathermap: { enabled: true, pollIntervalMs: 300000 },
    bergfex: { enabled: true, pollIntervalMs: 900000 },
    wetterzentrale: { enabled: true, pollIntervalMs: 600000 },
    wunderground: { enabled: true, pollIntervalMs: 600000 },
    polymarket: { enabled: true, pollIntervalMs: 60000 },
  },
  polymarket: {
    slugs: [
      { date: new Date().toISOString().substring(0, 10), slug: 'highest-temperature-in-munich-on-april-16-2026' },
      { date: new Date(Date.now() + 86400000).toISOString().substring(0, 10), slug: 'highest-temperature-in-munich-on-april-17-2026' },
    ],
  },
  apiKeys: {
    meteoblue: process.env.METEOBLUE_API_KEY,
    openweathermap: process.env.OPENWEATHERMAP_API_KEY,
    weathercom: process.env.WEATHERCOM_API_KEY,
  },
};
