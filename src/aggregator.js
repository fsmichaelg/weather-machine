class Aggregator {
  constructor() {
    this.sources = {};
    this.computed = {};
    // Sources excluded from CI calculation (shown separately)
    this.excludeFromCI = new Set(['polymarket']);
  }

  update(sourceName, result) {
    this.sources[sourceName] = result;
    this.recalculate();
  }

  recalculate() {
    const today = new Date().toISOString().substring(0, 10);
    const tomorrow = new Date(Date.now() + 86400000).toISOString().substring(0, 10);

    this.computed = {
      [today]: this.computeForDate(today),
      [tomorrow]: this.computeForDate(tomorrow),
    };
  }

  computeForDate(dateStr) {
    const samples = [];
    const sourceDetails = [];

    for (const [name, result] of Object.entries(this.sources)) {
      if (this.excludeFromCI.has(name)) continue;
      if (result.status !== 'ok') {
        sourceDetails.push({ name, status: 'error', maxTemp: null });
        continue;
      }
      const forecast = result.forecasts[dateStr];
      if (forecast && forecast.maxTemp !== null && forecast.maxTemp !== undefined) {
        samples.push(forecast.maxTemp);
        sourceDetails.push({ name, status: 'ok', maxTemp: forecast.maxTemp });
      } else {
        sourceDetails.push({ name, status: 'no_data', maxTemp: null });
      }
    }

    const n = samples.length;
    if (n === 0) {
      return { mean: null, stddev: null, ci95: null, sampleCount: 0, samples: [], sourceDetails, confidence: 'none' };
    }

    const mean = samples.reduce((a, b) => a + b, 0) / n;
    const stddev = n > 1
      ? Math.sqrt(samples.reduce((sum, x) => sum + (x - mean) ** 2, 0) / (n - 1))
      : 0;

    const ci95 = {
      low: Math.round((mean - 1.96 * stddev) * 10) / 10,
      high: Math.round((mean + 1.96 * stddev) * 10) / 10,
    };

    let confidence;
    if (n < 3) confidence = 'low';
    else if (n < 5) confidence = 'moderate';
    else confidence = 'high';

    return {
      mean: Math.round(mean * 10) / 10,
      stddev: Math.round(stddev * 10) / 10,
      ci95,
      sampleCount: n,
      samples,
      sourceDetails,
      confidence,
    };
  }

  // Extract series data per source per date for the chart
  getSeriesData() {
    const today = new Date().toISOString().substring(0, 10);
    const tomorrow = new Date(Date.now() + 86400000).toISOString().substring(0, 10);
    const result = {};

    for (const [name, sourceResult] of Object.entries(this.sources)) {
      if (this.excludeFromCI.has(name)) continue;
      if (sourceResult.status !== 'ok') continue;

      for (const date of [today, tomorrow]) {
        const forecast = sourceResult.forecasts?.[date];
        if (!forecast?.series?.length) continue;
        if (!result[date]) result[date] = {};
        result[date][name] = forecast.series;
      }
    }

    return result;
  }

  getState() {
    return {
      sources: this.sources,
      computed: this.computed,
      series: this.getSeriesData(),
      lastUpdated: new Date().toISOString(),
    };
  }
}

module.exports = Aggregator;
