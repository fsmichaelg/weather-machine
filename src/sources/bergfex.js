const BaseSource = require('./base-source');
const cheerio = require('cheerio');

class Bergfex extends BaseSource {
  constructor(config) {
    super('bergfex', config);
  }

  async getData() {
    const html = await this.fetchHTML('https://www.bergfex.de/sommer/oberding/wetter/');
    const $ = cheerio.load(html);

    const today = this.getTodayStr();
    const tomorrow = this.getTomorrowStr();

    const todayMax = this.parseTemp($('#forecast-day-0 .tmax').text());
    const tomorrowMax = this.parseTemp($('#forecast-day-1 .tmax').text());

    const forecasts = {};
    if (todayMax !== null) forecasts[today] = { maxTemp: todayMax, meanTemp: null };
    if (tomorrowMax !== null) forecasts[tomorrow] = { maxTemp: tomorrowMax, meanTemp: null };

    if (Object.keys(forecasts).length === 0) {
      throw new Error('Could not parse temperature from Bergfex HTML');
    }

    return forecasts;
  }

  parseTemp(text) {
    const match = text.match(/([-\d.]+)/);
    return match ? parseFloat(match[1]) : null;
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

module.exports = Bergfex;
