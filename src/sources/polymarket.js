const BaseSource = require('./base-source');
const WebSocket = require('ws');

const WS_URL = 'wss://ws-subscriptions-clob.polymarket.com/ws/market';
const PING_INTERVAL = 10000;
const RECONNECT_DELAY = 5000;

class Polymarket extends BaseSource {
  constructor(config) {
    super('polymarket', config);
    this.slugs = config.polymarket.slugs;
    this.ws = null;
    this.pingTimer = null;
    this.tokenMap = new Map(); // tokenId -> { date, outcomeIndex }
    this.eventData = {};       // date -> event data with outcomes
    this.onUpdate = null;      // callback for live updates
    this.wsConnected = false;
  }

  // Initial fetch via REST API (called by scheduler)
  async getData() {
    const results = await Promise.all(
      this.slugs.map(({ date, slug }) => this.fetchEvent(slug, date))
    );

    const forecasts = {};
    for (const result of results) {
      if (result) {
        forecasts[result.date] = result;
        this.eventData[result.date] = result;
      }
    }

    // Connect WebSocket after first successful fetch
    if (!this.wsConnected && this.tokenMap.size > 0) {
      this.connectWebSocket();
    }

    return forecasts;
  }

  async fetchEvent(slug, date) {
    const url = `https://gamma-api.polymarket.com/events?slug=${slug}`;
    const events = await this.fetchJSON(url);

    if (!Array.isArray(events) || events.length === 0) {
      throw new Error(`No event found for slug: ${slug}`);
    }

    const event = events[0];
    const outcomes = [];

    for (const market of event.markets) {
      const temp = this.parseTempFromQuestion(market.question);
      const prices = JSON.parse(market.outcomePrices);
      const yesPrice = parseFloat(prices[0]);
      const noPrice = parseFloat(prices[1]);

      // Parse clobTokenIds for WebSocket subscription
      let clobTokenIds = [];
      try {
        clobTokenIds = JSON.parse(market.clobTokenIds);
      } catch (e) { /* ignore */ }

      const outcome = {
        label: temp.label,
        tempValue: temp.value,
        isRange: temp.isRange,
        rangeDir: temp.rangeDir,
        yes: yesPrice,
        no: noPrice,
        yesTokenId: clobTokenIds[0] || null,
        noTokenId: clobTokenIds[1] || null,
      };

      outcomes.push(outcome);

      // Map token IDs to outcome for WebSocket updates
      if (outcome.yesTokenId) {
        this.tokenMap.set(outcome.yesTokenId, { date, label: temp.label, side: 'yes' });
      }
      if (outcome.noTokenId) {
        this.tokenMap.set(outcome.noTokenId, { date, label: temp.label, side: 'no' });
      }
    }

    outcomes.sort((a, b) => a.tempValue - b.tempValue);
    const mostLikely = outcomes.reduce((best, o) => o.yes > best.yes ? o : best, outcomes[0]);

    return {
      date,
      maxTemp: mostLikely.tempValue,
      meanTemp: null,
      outcomes,
      mostLikely: mostLikely.label,
      mostLikelyProb: mostLikely.yes,
      eventTitle: event.title,
      totalVolume: event.volume,
    };
  }

  connectWebSocket() {
    if (this.ws) {
      try { this.ws.close(); } catch (e) { /* ignore */ }
    }

    const allTokenIds = [...this.tokenMap.keys()];
    if (allTokenIds.length === 0) return;

    console.log(`[Polymarket WS] Connecting with ${allTokenIds.length} tokens...`);

    this.ws = new WebSocket(WS_URL);

    this.ws.on('open', () => {
      console.log('[Polymarket WS] Connected');
      this.wsConnected = true;

      // Subscribe to all token IDs
      const subscribeMsg = JSON.stringify({
        assets_ids: allTokenIds,
        type: 'market',
        custom_feature_enabled: true,
      });
      this.ws.send(subscribeMsg);

      // Start ping/pong heartbeat
      this.pingTimer = setInterval(() => {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.ws.send('PING');
        }
      }, PING_INTERVAL);
    });

    this.ws.on('message', (raw) => {
      const msg = raw.toString();
      if (msg === 'PONG') return;

      try {
        const data = JSON.parse(msg);
        this.handleWSMessage(data);
      } catch (e) {
        // ignore non-JSON messages
      }
    });

    this.ws.on('close', () => {
      console.log('[Polymarket WS] Disconnected, reconnecting...');
      this.wsConnected = false;
      clearInterval(this.pingTimer);
      setTimeout(() => this.connectWebSocket(), RECONNECT_DELAY);
    });

    this.ws.on('error', (err) => {
      console.error('[Polymarket WS] Error:', err.message);
    });
  }

  handleWSMessage(data) {
    let updated = false;

    if (data.event_type === 'last_trade_price' || data.event_type === 'price_change') {
      updated = this.handlePriceUpdate(data);
    }

    if (data.event_type === 'price_change' && Array.isArray(data.price_changes)) {
      for (const change of data.price_changes) {
        if (this.handleBestBidAsk(change)) updated = true;
      }
    }

    if (updated && this.onUpdate) {
      this.onUpdate();
    }
  }

  handlePriceUpdate(data) {
    const tokenId = data.asset_id;
    const mapping = this.tokenMap.get(tokenId);
    if (!mapping) return false;

    const eventData = this.eventData[mapping.date];
    if (!eventData) return false;

    const outcome = eventData.outcomes.find(o => o.label === mapping.label);
    if (!outcome) return false;

    // For last_trade_price, update the price directly
    if (data.event_type === 'last_trade_price' && data.price) {
      const price = parseFloat(data.price);
      if (mapping.side === 'yes') {
        outcome.yes = price;
        outcome.no = Math.round((1 - price) * 10000) / 10000;
      } else {
        outcome.no = price;
        outcome.yes = Math.round((1 - price) * 10000) / 10000;
      }
      this.recalcMostLikely(eventData);
      return true;
    }

    return false;
  }

  handleBestBidAsk(change) {
    const tokenId = change.asset_id;
    const mapping = this.tokenMap.get(tokenId);
    if (!mapping) return false;

    const eventData = this.eventData[mapping.date];
    if (!eventData) return false;

    const outcome = eventData.outcomes.find(o => o.label === mapping.label);
    if (!outcome) return false;

    // Use midpoint of best_bid and best_ask as current price
    if (change.best_bid != null && change.best_ask != null) {
      const mid = (parseFloat(change.best_bid) + parseFloat(change.best_ask)) / 2;
      if (mapping.side === 'yes') {
        outcome.yes = Math.round(mid * 10000) / 10000;
        outcome.no = Math.round((1 - mid) * 10000) / 10000;
      }
      this.recalcMostLikely(eventData);
      return true;
    }

    return false;
  }

  recalcMostLikely(eventData) {
    const mostLikely = eventData.outcomes.reduce(
      (best, o) => o.yes > best.yes ? o : best,
      eventData.outcomes[0]
    );
    eventData.mostLikely = mostLikely.label;
    eventData.mostLikelyProb = mostLikely.yes;
    eventData.maxTemp = mostLikely.tempValue;
  }

  // Called by scheduler to set up live update callback
  setUpdateCallback(callback) {
    this.onUpdate = callback;
  }

  // Override fetch to also return the live eventData
  async fetch() {
    const fetchedAt = new Date().toISOString();
    try {
      const forecasts = await this.getData();
      return { source: this.name, fetchedAt, status: 'ok', error: null, forecasts };
    } catch (err) {
      // If we have cached data from WS, return that instead
      if (Object.keys(this.eventData).length > 0) {
        return { source: this.name, fetchedAt, status: 'ok', error: null, forecasts: this.eventData };
      }
      return { source: this.name, fetchedAt, status: 'error', error: err.message, forecasts: {} };
    }
  }

  // Get current state (for live broadcasts without re-fetching)
  getLiveState() {
    if (Object.keys(this.eventData).length === 0) return null;
    return {
      source: this.name,
      fetchedAt: new Date().toISOString(),
      status: 'ok',
      error: null,
      forecasts: this.eventData,
    };
  }

  parseTempFromQuestion(question) {
    const belowMatch = question.match(/be\s+(\d+)°C\s+or\s+below/i);
    if (belowMatch) {
      return { label: `≤${belowMatch[1]}°C`, value: parseInt(belowMatch[1]), isRange: true, rangeDir: 'below' };
    }

    const higherMatch = question.match(/be\s+(\d+)°C\s+or\s+higher/i);
    if (higherMatch) {
      return { label: `≥${higherMatch[1]}°C`, value: parseInt(higherMatch[1]), isRange: true, rangeDir: 'above' };
    }

    const exactMatch = question.match(/be\s+(\d+)°C/i);
    if (exactMatch) {
      return { label: `${exactMatch[1]}°C`, value: parseInt(exactMatch[1]), isRange: false, rangeDir: null };
    }

    return { label: '?', value: 0, isRange: false, rangeDir: null };
  }

  getTodayStr() {
    return new Date().toISOString().substring(0, 10);
  }

  getTomorrowStr() {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().substring(0, 10);
  }
}

module.exports = Polymarket;
