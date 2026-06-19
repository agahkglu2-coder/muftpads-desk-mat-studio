function median(values) {
  const clean = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!clean.length) return 0;
  const middle = Math.floor(clean.length / 2);
  return clean.length % 2 ? clean[middle] : (clean[middle - 1] + clean[middle]) / 2;
}

export function calculateRates(snapshot = {}) {
  const impressions = Number(snapshot.impressions) || 0;
  const visits = Number(snapshot.visits) || 0;
  const orders = Number(snapshot.orders) || 0;
  return {
    ctr: impressions > 0 ? (visits / impressions) * 100 : 0,
    conversionRate: visits > 0 ? (orders / visits) * 100 : 0,
  };
}

export function diagnosePerformance(snapshot, peerSnapshots = []) {
  const current = { ...snapshot, ...calculateRates(snapshot) };
  if (current.impressions < 100 || current.visits < 30) {
    return {
      status: 'insufficient-data',
      stage: 'learning',
      summary: 'Insufficient data for a reliable diagnosis.',
      actions: ['Collect at least 100 impressions and 30 visits before making a major SEO change.'],
      metrics: current,
    };
  }

  const peers = peerSnapshots.map((item) => ({ ...item, ...calculateRates(item) }));
  const medians = {
    impressions: median(peers.map((item) => Number(item.impressions) || 0)),
    ctr: median(peers.map((item) => item.ctr)),
    conversionRate: median(peers.map((item) => item.conversionRate)),
  };

  if (medians.impressions > 0 && current.impressions < medians.impressions * 0.6) {
    return {
      status: 'action-needed',
      stage: 'search-relevance',
      summary: 'Impressions are materially below comparable listings.',
      actions: [
        'Review primary-query demand and listing relevance.',
        'Check the most specific category and all applicable attributes.',
        'Replace unsupported or unproven keyword targets.',
      ],
      metrics: current,
      medians,
    };
  }

  const ctrBenchmark = medians.ctr || 1;
  if (current.ctr < ctrBenchmark * 0.7) {
    return {
      status: 'action-needed',
      stage: 'click-readiness',
      summary: 'The listing is shown, but its click-through rate is weak.',
      actions: [
        'Improve the first photo crop, contrast, and product visibility.',
        'Make the opening title phrase clearer and more specific.',
        'Compare visible price and shipping presentation with nearby results.',
      ],
      metrics: current,
      medians,
    };
  }

  const conversionBenchmark = medians.conversionRate || 1;
  if (current.conversionRate < conversionBenchmark * 0.7) {
    return {
      status: 'action-needed',
      stage: 'conversion-readiness',
      summary: 'Traffic is arriving, but purchase conversion is weak.',
      actions: [
        'Add product-detail, scale, care, and lifestyle photos.',
        'Move essential product facts to the top of the description.',
        'Review processing time, shipping cost, returns, and buyer reassurance.',
      ],
      metrics: current,
      medians,
    };
  }

  return {
    status: 'healthy',
    stage: 'monitor',
    summary: 'The listing is performing near or above comparable listings.',
    actions: ['Avoid broad changes; monitor the next snapshot and test one variable at a time.'],
    metrics: current,
    medians,
  };
}
