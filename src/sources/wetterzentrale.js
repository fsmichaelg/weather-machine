const BaseSource = require('./base-source');

class Wetterzentrale extends BaseSource {
  constructor(config) {
    super('wetterzentrale', config);
  }

  async getData() {
    const today = this.getTodayStr();
    const url = `https://www.wetterzentrale.de/op_feed.php?geoid=142560&var=4,5,10,83,82,86,87&date=${today}&model=gfs&member=OP&bw=1&tr=1`;
    const data = await this.fetchJSON(url);

    if (!Array.isArray(data) || data.length === 0 || !data[0].forecast) {
      throw new Error('Unexpected Wetterzentrale response format');
    }

    const forecast = data[0].forecast;
    const tomorrow = this.getTomorrowStr();
    const grouped = {};

    for (const entry of forecast) {
      if (entry.TMP_2 === undefined || entry.dt === undefined) continue;
      const utcDate = new Date(entry.dt);
      // Convert UTC to local (Europe/Berlin = UTC+2 in summer)
      const localMs = entry.dt + 2 * 3600 * 1000;
      const localDate = new Date(localMs);
      const dateStr = localDate.toISOString().substring(0, 10);
      const hour = localDate.getUTCHours();
      const minute = localDate.getUTCMinutes();

      if (!grouped[dateStr]) grouped[dateStr] = [];
      grouped[dateStr].push({
        hour,
        minute,
        temp: Math.round(entry.TMP_2 * 10) / 10,
      });
    }

    const buildForecast = (dateStr) => {
      if (!grouped[dateStr]) return null;
      const entries = grouped[dateStr].sort(
        (a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute)
      );
      return {
        maxTemp: Math.max(...entries.map(e => e.temp)),
        meanTemp: null,
        series: entries.map(e => ({ hour: e.hour, minute: e.minute, temp: e.temp })),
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

module.exports = Wetterzentrale;
