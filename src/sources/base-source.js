class BaseSource {
  constructor(name, config) {
    this.name = name;
    this.config = config;
    this.timeoutMs = 15000;
  }

  async fetchWithTimeout(url, options = {}) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(url, {
        ...options,
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          ...options.headers,
        },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res;
    } finally {
      clearTimeout(timeout);
    }
  }

  async fetchJSON(url) {
    const res = await this.fetchWithTimeout(url);
    return res.json();
  }

  async fetchHTML(url) {
    const res = await this.fetchWithTimeout(url);
    return res.text();
  }

  async fetch() {
    const fetchedAt = new Date().toISOString();
    try {
      const forecasts = await this.getData();
      return { source: this.name, fetchedAt, status: 'ok', error: null, forecasts };
    } catch (err) {
      return { source: this.name, fetchedAt, status: 'error', error: err.message, forecasts: {} };
    }
  }

  // Override in subclasses
  async getData() {
    throw new Error('getData() must be implemented');
  }
}

module.exports = BaseSource;
