class Scheduler {
  constructor(sources, aggregator, sseManager, config, dataLogger) {
    this.sources = sources;
    this.aggregator = aggregator;
    this.sseManager = sseManager;
    this.config = config;
    this.dataLogger = dataLogger;
    this.intervals = {};
    this.intervalMs = {};
  }

  async start() {
    let delay = 0;
    for (const source of this.sources) {
      const cfg = this.config.sources[source.name];
      if (!cfg || !cfg.enabled) continue;

      this.intervalMs[source.name] = cfg.pollIntervalMs;

      // Wire up Polymarket live update callback
      if (source.name === 'polymarket' && source.setUpdateCallback) {
        source.setUpdateCallback(() => {
          const liveState = source.getLiveState();
          if (liveState) {
            this.aggregator.update('polymarket', liveState);
            this.sseManager.broadcast(this.getFullState());
          }
        });
      }

      // Staggered initial fetch
      setTimeout(() => {
        this.fetchAndBroadcast(source);
        this.intervals[source.name] = setInterval(
          () => this.fetchAndBroadcast(source),
          this.intervalMs[source.name]
        );
      }, delay);
      delay += 500;
    }
  }

  async fetchAndBroadcast(source) {
    const result = await source.fetch();
    this.aggregator.update(source.name, result);
    if (this.dataLogger && source.name !== 'polymarket') {
      this.dataLogger.record(source.name, result);
    }
    this.sseManager.broadcast(this.getFullState());
  }

  getFullState() {
    const state = this.aggregator.getState();
    if (this.dataLogger) {
      state.log = this.dataLogger.getAll();
    }
    return state;
  }

  updateInterval(sourceName, newMs) {
    const source = this.sources.find(s => s.name === sourceName);
    if (!source) return false;

    this.intervalMs[sourceName] = newMs;
    if (this.intervals[sourceName]) {
      clearInterval(this.intervals[sourceName]);
    }
    this.intervals[sourceName] = setInterval(
      () => this.fetchAndBroadcast(source),
      newMs
    );
    return true;
  }

  async refreshSource(sourceName) {
    const source = this.sources.find(s => s.name === sourceName);
    if (!source) return false;
    await this.fetchAndBroadcast(source);
    return true;
  }

  getIntervals() {
    return { ...this.intervalMs };
  }
}

module.exports = Scheduler;
