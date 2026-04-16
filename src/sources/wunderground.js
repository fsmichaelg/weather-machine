const BaseSource = require('./base-source');

class Wunderground extends BaseSource {
  constructor(config) {
    super('wunderground', config);
  }

  async getData() {
    const url = `https://api.weather.com/v3/wx/forecast/daily/5day?geocode=${this.config.lat},${this.config.lon}&format=json&units=m&language=en-US&apiKey=${this.config.apiKeys.weathercom}`;
    const data = await this.fetchJSON(url);

    const today = this.getTodayStr();
    const tomorrow = this.getTomorrowStr();
    const forecasts = {};

    if (data.calendarDayTemperatureMax) {
      const maxTemps = data.calendarDayTemperatureMax;
      if (maxTemps[0] !== null) forecasts[today] = { maxTemp: maxTemps[0], meanTemp: null };
      if (maxTemps[1] !== null) forecasts[tomorrow] = { maxTemp: maxTemps[1], meanTemp: null };
    } else {
      throw new Error('calendarDayTemperatureMax not found in response');
    }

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

module.exports = Wunderground;
