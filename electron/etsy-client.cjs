const ETSY_API_BASE = 'https://openapi.etsy.com/v3';

function parseEtsyUrl(input) {
  let url;
  try { url = new URL(String(input).trim()); } catch (_) { throw new Error(`Invalid Etsy URL: ${input}`); }
  if (!/(^|\.)etsy\.com$/i.test(url.hostname)) throw new Error(`Not an Etsy URL: ${input}`);
  const listingMatch = url.pathname.match(/\/listing\/(\d+)/i);
  if (listingMatch) return { type: 'listing', listingId: listingMatch[1], sourceUrl: url.href };
  const shopMatch = url.pathname.match(/\/shop\/([^/?#]+)/i);
  if (shopMatch) return { type: 'shop', shopName: decodeURIComponent(shopMatch[1]), sourceUrl: url.href };
  throw new Error(`Unsupported Etsy URL: ${input}`);
}

class EtsyClient {
  constructor({ secretStore }) {
    this.secretStore = secretStore;
  }

  get apiKey() {
    const keystring = this.secretStore.get('etsyKeystring') || this.secretStore.get('etsyApiKey');
    const sharedSecret = this.secretStore.get('etsySharedSecret');
    if (!keystring || !sharedSecret) throw new Error('Etsy keystring and shared secret are not configured.');
    return `${keystring}:${sharedSecret}`;
  }

  get clientId() {
    const keystring = this.secretStore.get('etsyKeystring') || this.secretStore.get('etsyApiKey');
    if (!keystring) throw new Error('Etsy keystring is not configured.');
    return keystring;
  }

  get tokens() {
    const value = this.secretStore.get('etsyAccessToken');
    if (!value) return null;
    try { return JSON.parse(value); } catch (_) { return null; }
  }

  async request(path, { method = 'GET', body, auth = false, headers = {}, retry = true } = {}) {
    const requestHeaders = { 'x-api-key': this.apiKey, ...headers };
    if (auth) {
      let tokens = this.tokens;
      const expiresAt = Number(tokens?.obtained_at || 0) + (Number(tokens?.expires_in || 0) * 1000);
      if (tokens?.refresh_token && expiresAt && expiresAt < Date.now() + 60000) {
        tokens = await this.refreshAccessToken();
      }
      const token = tokens?.access_token;
      if (!token) throw new Error('Etsy account is not connected.');
      requestHeaders.authorization = `Bearer ${token}`;
    }
    if (body && !(body instanceof FormData)) requestHeaders['content-type'] = 'application/json';
    const response = await fetch(`${ETSY_API_BASE}${path}`, {
      method,
      headers: requestHeaders,
      body: body ? (body instanceof FormData ? body : JSON.stringify(body)) : undefined,
    });
    const raw = await response.text();
    let payload = raw;
    try { payload = raw ? JSON.parse(raw) : {}; } catch (_) {}
    if (response.status === 401 && auth && retry && this.tokens?.refresh_token) {
      await this.refreshAccessToken();
      return this.request(path, { method, body, auth, headers, retry: false });
    }
    if (!response.ok) {
      const detail = payload?.error || payload?.message || raw || response.statusText;
      throw new Error(`Etsy ${response.status}: ${detail}`);
    }
    return payload;
  }

  async refreshAccessToken() {
    const current = this.tokens;
    if (!current?.refresh_token) throw new Error('Etsy refresh token is unavailable. Reconnect the shop.');
    const response = await fetch('https://api.etsy.com/v3/public/oauth/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: this.clientId,
        refresh_token: current.refresh_token,
      }),
    });
    const next = await response.json();
    if (!response.ok) throw new Error(next.error_description || next.error || 'Etsy token refresh failed.');
    next.refresh_token = next.refresh_token || current.refresh_token;
    next.obtained_at = Date.now();
    this.secretStore.set('etsyAccessToken', JSON.stringify(next));
    return next;
  }

  async getListing(listingId, sourceUrl = '') {
    const listing = await this.request(`/application/listings/${listingId}?includes=Images,Shop,Inventory`);
    return this.normalizeListing(listing, sourceUrl);
  }

  async getShopListings(shopName, sourceUrl = '') {
    const shopResult = await this.request(`/application/shops?shop_name=${encodeURIComponent(shopName)}`);
    const shop = shopResult.results?.[0] || shopResult;
    const shopId = shop.shop_id;
    if (!shopId) throw new Error(`Etsy shop could not be resolved: ${shopName}`);
    const response = await this.request(`/application/shops/${shopId}/listings/active?limit=100&includes=Images,Inventory`);
    return (response.results || []).map((listing) => this.normalizeListing(listing, sourceUrl));
  }

  async collect(urls) {
    const results = [];
    const errors = [];
    for (const rawUrl of urls) {
      try {
        const parsed = parseEtsyUrl(rawUrl);
        if (parsed.type === 'listing') results.push(await this.getListing(parsed.listingId, parsed.sourceUrl));
        else results.push(...await this.getShopListings(parsed.shopName, parsed.sourceUrl));
      } catch (error) {
        errors.push({ url: rawUrl, error: error.message });
      }
    }
    if (!results.length && errors.length) throw new Error(errors.map((item) => item.error).join(' | '));
    return { listings: results, errors };
  }

  normalizeListing(listing, sourceUrl) {
    return {
      sourceUrl,
      listingId: String(listing.listing_id || ''),
      shopId: String(listing.shop_id || listing.Shop?.shop_id || ''),
      title: listing.title || '',
      description: listing.description || '',
      tags: listing.tags || [],
      price: listing.price || null,
      taxonomyId: listing.taxonomy_id || null,
      images: (listing.images || listing.Images || []).map((image) => ({
        id: image.listing_image_id,
        url: image.url_fullxfull || image.url_570xN || image.url_170x135,
      })),
      inventory: listing.inventory || listing.Inventory || null,
      collectedAt: new Date().toISOString(),
    };
  }
}

module.exports = { ETSY_API_BASE, EtsyClient, parseEtsyUrl };
