import { describe, expect, it, vi } from 'vitest';
import publisherModule from '../electron/etsy-publisher.cjs';
const { EtsyDraftPublisher } = publisherModule;

describe('Etsy publisher idempotency', () => {
  it('reuses a recorded Etsy listing without creating another draft', async () => {
    const database = { findPublishAttempt: () => ({ etsy_listing_id: '42' }) };
    const etsyClient = { request: vi.fn() };
    const publisher = new EtsyDraftPublisher({ database, etsyClient });
    const result = await publisher.createDraft({ id: 'product-1', stage: 'approved' }, {});
    expect(result).toEqual({ listingId: '42', reused: true });
    expect(etsyClient.request).not.toHaveBeenCalled();
  });

  it('blocks publishing when required Etsy template IDs are missing', async () => {
    const database = { findPublishAttempt: () => null };
    const publisher = new EtsyDraftPublisher({ database, etsyClient: { request: vi.fn() } });
    await expect(publisher.createDraft({ id: 'product-2', stage: 'approved' }, { variations: [] }))
      .rejects.toThrow(/shop ID|listing template/);
  });
});
