import { describe, expect, it } from 'vitest';
import etsy from '../electron/etsy-client.cjs';
import oauth from '../electron/etsy-oauth.cjs';
const { EtsyClient, parseEtsyUrl } = etsy;
const { normalizeRedirectUri } = oauth;

describe('Etsy source URLs', () => {
  it('extracts listing IDs', () => {
    expect(parseEtsyUrl('https://www.etsy.com/listing/123456789/example')).toMatchObject({
      type: 'listing', listingId: '123456789',
    });
  });

  it('extracts shop names and rejects other hosts', () => {
    expect(parseEtsyUrl('https://www.etsy.com/shop/Muftpads')).toMatchObject({ type: 'shop', shopName: 'Muftpads' });
    expect(() => parseEtsyUrl('https://example.com/listing/123')).toThrow(/Not an Etsy URL/);
  });

  it('requires HTTPS and preserves the exact registered callback path', () => {
    expect(() => normalizeRedirectUri('http://127.0.0.1/callback')).toThrow(/https/);
    expect(normalizeRedirectUri('https://example.com/etsy/callback?old=1'))
      .toBe('https://example.com/etsy/callback');
  });

  it('builds the current Etsy x-api-key value from keystring and shared secret', () => {
    const values = { etsyKeystring: 'key', etsySharedSecret: 'secret' };
    const client = new EtsyClient({ secretStore: { get: (name) => values[name] || '' } });
    expect(client.apiKey).toBe('key:secret');
    expect(client.clientId).toBe('key');
  });
});
