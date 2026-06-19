import { describe, expect, it } from 'vitest';
import workflow from '../src/shared/workflow.cjs';
const { canTransition, assertTransition } = workflow;

describe('product workflow', () => {
  it('allows only the next stage or the current stage', () => {
    expect(canTransition('awaiting_design', 'design_validated')).toBe(true);
    expect(canTransition('awaiting_design', 'mockups_ready')).toBe(false);
    expect(canTransition('approved', 'etsy_draft')).toBe(true);
  });

  it('rejects workflow jumps', () => {
    expect(() => assertTransition('competitors_collected', 'approved')).toThrow(/Invalid workflow transition/);
  });
});
