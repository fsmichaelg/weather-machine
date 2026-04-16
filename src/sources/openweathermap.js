const BaseSource = require('./base-source');

class OpenWeatherMap extends BaseSource {
  constructor(config) {
    super('openweathermap', config);
  }

  async getData() {
    // cnt=16 gives ~48h, enough for today + tomorrow
    const url = `https://api.openweathermap.org/data/2.5/forecast?lat=${this.config.lat}&lon=${this.config.lon}&appid=${this.config.apiKeys.openweathermap}&units=metric&cnt=16`;
    const data = await this.fetchJSON(url);

    const today = this.getTodayStr();
    const tomorrow = this.getTomorrowStr();
    const grouped = {};

    for (const entry of data.list) {
      const dateStr = entry.dt_txt.substring(0, 10);
      if (!grouped[dateStr]) grouped[dateStr] = [];
      // dt_txt format: "2026-04-15 09:00:00" (UTC)
      const [, timeStr] = entry.dt_txt.split(' ');
      const [utcH, utcM] = timeStr.split(':').map(Number);
      // Convert UTC to local (Europe/Berlin = UTC+2 in summer)
      let localH = utcH + 2;
      let localDate = dateStr;
      if (localH >= 24) {
        localH -= 24;
        // Entry spills into next day
        const d = new Date(dateStr + 'T00:00:00Z');
        d.setUTCDate(d.getUTCDate() + 1);
        localDate = d.toISOString().substring(0, 10);
      }
      grouped[dateStr].push({
        localDate,
        hour: localH,
        minute: utcM,
        temp: Math.round(entry.main.temp * 10) / 10,
        tempMax: entry.main.temp_max,
      });
    }

    const buildForecast = (dateStr) => {
      if (!grouped[dateStr]) return null;
      const entries = grouped[dateStr];
      return {
        maxTemp: Math.max(...entries.map(e => e.tempMax)),
        meanTemp: null,
        series: entries
          .map(e => ({ hour: e.hour, minute: e.minute, temp: e.temp }))
          .sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute)),
      };
    };

    const forecasts = {};
    const fToday = buildForecast(today);
    const fTomorrow = buildForecast(tomorrow);
    if (fToday) forecasts[today] = fToday;
    if (fTomorrow) forecasts[tomorrow] = fTomorrow;

    return forecasts;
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

module.exports = OpenWeatherMap;
