const BaseSource = require('./base-source');

class Meteoblue extends BaseSource {
  constructor(config) {
    super('meteoblue', config);
  }

  async getData() {
    const url = `https://my.meteoblue.com/packages/basic-day?apikey=${this.config.apiKeys.meteoblue}&lat=${this.config.lat}&lon=${this.config.lon}&asl=171&format=json&forecast_days=2&history_days=0`;
    const data = await this.fetchJSON(url);

    const days = data.data_day;
    const forecasts = {};

    for (let i = 0; i < days.time.length && i < 2; i++) {
      forecasts[days.time[i]] = {
        maxTemp: days.temperature_max[i],
        meanTemp: days.temperature_mean[i],
      };
    }

    return forecasts;
  }
}

module.exports = Meteoblue;
