const express = require('express');
const path = require('path');
const config = require('./config');
const Aggregator = require('./src/aggregator');
const SSEManager = require('./src/sse-manager');
const Scheduler = require('./src/scheduler');
const DataLogger = require('./src/data-logger');

const BrightSky = require('./src/sources/brightsky');
const Meteoblue = require('./src/sources/meteoblue');
const OpenWeatherMap = require('./src/sources/openweathermap');
const Bergfex = require('./src/sources/bergfex');
const Wetterzentrale = require('./src/sources/wetterzentrale');
const Wunderground = require('./src/sources/wunderground');
const Polymarket = require('./src/sources/polymarket');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const aggregator = new Aggregator();
const sseManager = new SSEManager();
const dataLogger = new DataLogger();

const sources = [
  new BrightSky(config),
  new Meteoblue(config),
  new OpenWeatherMap(config),
  new Bergfex(config),
  new Wetterzentrale(config),
  new Wunderground(config),
  new Polymarket(config),
];

const scheduler = new Scheduler(sources, aggregator, sseManager, config, dataLogger);

app.get('/api/state', (req, res) => {
  res.json(aggregator.getState());
});

app.get('/api/events', (req, res) => {
  sseManager.addClient(res);
  res.write(`data: ${JSON.stringify(scheduler.getFullState())}\n\n`);
});

app.get('/api/log', (req, res) => {
  const date = req.query.date;
  if (date) {
    res.json(dataLogger.getForDate(date));
  } else {
    res.json(dataLogger.getAll());
  }
});

app.post('/api/config', (req, res) => {
  const { source, pollIntervalMs } = req.body;
  if (!source || !pollIntervalMs || pollIntervalMs < 1000) {
    return res.status(400).json({ error: 'source and pollIntervalMs (>= 1000) required' });
  }
  const ok = scheduler.updateInterval(source, pollIntervalMs);
  if (!ok) return res.status(404).json({ error: `Source "${source}" not found` });
  res.json({ ok: true, source, pollIntervalMs });
});

app.post('/api/sources/:name/refresh', async (req, res) => {
  const ok = await scheduler.refreshSource(req.params.name);
  if (!ok) return res.status(404).json({ error: `Source "${req.params.name}" not found` });
  res.json({ ok: true });
});

app.get('/api/intervals', (req, res) => {
  res.json(scheduler.getIntervals());
});

const port = process.env.PORT || config.port;
app.listen(port, () => {
  console.log(`Weather Machine running on http://localhost:${port}`);
  scheduler.start();
});
