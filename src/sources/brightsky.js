const BaseSource = require('./base-source');

class BrightSky extends BaseSource {
  constructor(config) {
    super('brightsky', config);
  }

  async getData() {
    const today = this.getTodayStr();
    const tomorrow = this.getTomorrowStr();

    const [dataToday, dataTomorrow] = await Promise.all([
      this.fetchJSON(`https://api.brightsky.dev/weather?lat=${this.config.lat}&lon=${this.config.lon}&date=${today}`),
      this.fetchJSON(`https://api.brightsky.dev/weather?lat=${this.config.lat}&lon=${this.config.lon}&date=${tomorrow}`),
    ]);

    return {
      [today]: {
        maxTemp: this.getMaxTemp(dataToday.weather, today),
        meanTemp: null,
        series: this.getSeries(dataToday.weather, today),
      },
      [tomorrow]: {
        maxTemp: this.getMaxTemp(dataTomorrow.weather, tomorrow),
        meanTemp: null,
        series: this.getSeries(dataTomorrow.weather, tomorrow),
      },
    };
  }

  getMaxTemp(entries, dateStr) {
    const temps = this.getDayEntries(entries, dateStr).map(e => e.temperature).filter(t => t !== null);
    if (temps.length === 0) return null;
    return Math.max(...temps);
  }

  getSeries(entries, dateStr) {
    return this.getDayEntries(entries, dateStr)
      .filter(e => e.temperature !== null)
      .map(e => {
        // BrightSky timestamps are UTC, e.g. "2026-04-15T06:00:00+00:00"
        const ts = new Date(e.timestamp);
        return {
          // Store as local hour in Europe/Berlin (UTC+2 in summer)
          hour: ts.getUTCHours() + 2 >= 24
            ? ts.getUTCHours() + 2 - 24
            : ts.getUTCHours() + 2,
          minute: 0,
          temp: Math.round(e.temperature * 10) / 10,
        };
      })
      .sort((a, b) => a.hour - b.hour);
  }

  getDayEntries(entries, dateStr) {
    return entries.filter(e => e.timestamp.startsWith(dateStr));
  }

  getTodayStr() {
    const d = new Date();
    return d.toISOString().substring(0, 10);
  }

  getTomorrowStr() {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().substring(0, 10);
  }
}

module.exports = BrightSky;
