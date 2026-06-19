const { resolveLayerSelection, scoreCandidate, scoreName } = require('../src/shared/layer-utils.cjs');

describe('layer-utils', () => {
  test('scoreName prioritizes design keywords', () => {
    expect(scoreName('Your Design Here')).toBeGreaterThan(scoreName('Artwork'));
    expect(scoreName('Screen Area')).toBeGreaterThan(0);
  });

  test('scoreName penalizes generated ai layer names', () => {
    expect(scoreName('Gemini_Generated_Image_123')).toBeLessThan(0);
  });

  test('scoreCandidate rewards large areas with matching keywords', () => {
    const designScore = scoreCandidate({
      name: 'design layer',
      area: 120000,
      depth: 0,
    });
    const plainScore = scoreCandidate({
      name: 'shadow',
      area: 120000,
      depth: 0,
    });

    expect(designScore).toBeGreaterThan(plainScore);
  });

  test('resolveLayerSelection uses override when available', () => {
    const result = resolveLayerSelection(
      [
        { id: 'one', name: 'screen', area: 4000, depth: 0 },
        { id: 'two', name: 'design', area: 3000, depth: 0 },
      ],
      'one',
    );

    expect(result.selected.id).toBe('one');
    expect(result.ambiguous).toBe(false);
  });

  test('resolveLayerSelection picks keyword match over larger non-keyword layer', () => {
    const result = resolveLayerSelection([
      { id: 'one', name: 'reflection', area: 140000, depth: 0 },
      { id: 'two', name: 'your design', area: 70000, depth: 0 },
    ]);

    expect(result.selected.id).toBe('two');
  });

  test('resolveLayerSelection avoids generated image layers when neutral alternatives exist', () => {
    const result = resolveLayerSelection([
      { id: 'one', name: 'Dikdörtgen 1', area: 700000, depth: 0 },
      { id: 'two', name: 'Gemini_Generated_Image_123', area: 1000000, depth: 0 },
    ]);

    expect(result.selected.id).toBe('one');
  });
});
