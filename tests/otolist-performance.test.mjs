import test from 'node:test';
import assert from 'node:assert/strict';
import { diagnosePerformance } from '../src/core/seo/performance.mjs';

test('requires minimum data before diagnosis', () => {
  const result = diagnosePerformance({ impressions: 99, visits: 29, orders: 0 }, []);
  assert.equal(result.status, 'insufficient-data');
});

test('diagnoses low impressions against peer median', () => {
  const result = diagnosePerformance(
    { impressions: 150, visits: 35, orders: 2 },
    [
      { impressions: 500, visits: 40, orders: 2 },
      { impressions: 600, visits: 45, orders: 2 },
      { impressions: 700, visits: 50, orders: 3 },
    ],
  );
  assert.equal(result.stage, 'search-relevance');
});

test('diagnoses weak click-through rate', () => {
  const result = diagnosePerformance(
    { impressions: 1000, visits: 30, orders: 2 },
    [
      { impressions: 1000, visits: 80, orders: 3 },
      { impressions: 1100, visits: 99, orders: 4 },
    ],
  );
  assert.equal(result.stage, 'click-readiness');
});

test('diagnoses weak conversion after adequate traffic', () => {
  const result = diagnosePerformance(
    { impressions: 1000, visits: 80, orders: 0 },
    [
      { impressions: 1000, visits: 80, orders: 4 },
      { impressions: 1000, visits: 90, orders: 5 },
    ],
  );
  assert.equal(result.stage, 'conversion-readiness');
});
