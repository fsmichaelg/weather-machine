const fs = require('fs');
const path = require('path');

const LOG_FILE = path.join(__dirname, '..', 'data', 'log.json');
// Keep at most this many entries per source per day
const MAX_ENTRIES_PER_SOURCE = 2000;

class DataLogger {
  constructor() {
    this.log = this.load();
  }

  load() {
    try {
      if (fs.existsSync(LOG_FILE)) {
        return JSON.parse(fs.readFileSync(LOG_FILE, 'utf8'));
      }
    } catch (e) {
      console.error('[DataLogger] Failed to load log:', e.message);
    }
    return {};
  }

  save() {
    try {
      fs.writeFileSync(LOG_FILE, JSON.stringify(this.log), 'utf8');
    } catch (e) {
      console.error('[DataLogger] Failed to save log:', e.message);
    }
  }

  // Record a fetch result from a source
  record(sourceName, result) {
    if (result.status !== 'ok') return;
    const fetchedAt = result.fetchedAt;

    for (const [dateStr, forecast] of Object.entries(result.forecasts || {})) {
      if (!forecast || forecast.maxTemp == null) continue;

      if (!this.log[dateStr]) this.log[dateStr] = {};
      if (!this.log[dateStr][sourceName]) this.log[dateStr][sourceName] = [];

      const entries = this.log[dateStr][sourceName];

      // Avoid duplicate consecutive identical values (same maxTemp within same minute)
      const last = entries[entries.length - 1];
      if (last &&
          last.maxTemp === forecast.maxTemp &&
          fetchedAt.substring(0, 16) === last.fetchedAt.substring(0, 16)) {
        // Update timestamp but don't duplicate
        last.fetchedAt = fetchedAt;
      } else {
        entries.push({
          fetchedAt,
          maxTemp: Math.round(forecast.maxTemp * 10) / 10,
          meanTemp: forecast.meanTemp != null
            ? Math.round(forecast.meanTemp * 10) / 10
            : null,
        });
      }

      // Trim old entries
      if (entries.length > MAX_ENTRIES_PER_SOURCE) {
        this.log[dateStr][sourceName] = entries.slice(-MAX_ENTRIES_PER_SOURCE);
      }
    }

    this.save();
  }

  // Get all logged entries for a specific date
  getForDate(dateStr) {
    return this.log[dateStr] || {};
  }

  // Get full log
  getAll() {
    return this.log;
  }
}

module.exports = DataLogger;
