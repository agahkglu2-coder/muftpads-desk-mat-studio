const crypto = require('node:crypto');
const { shell } = require('electron');

const AUTHORIZE_URL = 'https://www.etsy.com/oauth/connect';
const TOKEN_URL = 'https://api.etsy.com/v3/public/oauth/token';

function base64Url(buffer) {
  return buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function normalizeRedirectUri(value) {
  let url;
  try { url = new URL(String(value || '').trim()); } catch (_) {
    throw new Error('Enter the HTTPS callback URL registered in your Etsy app.');
  }
  if (url.protocol !== 'https:') throw new Error('Etsy requires the redirect URI to use https://.');
  url.hash = '';
  url.search = '';
  return url.href;
}

class EtsyOAuth {
  constructor({ secretStore, settingsStore }) {
    this.secretStore = secretStore;
    this.settingsStore = settingsStore;
    this.pending = null;
  }

  get clientId() {
    const value = this.secretStore.get('etsyKeystring') || this.secretStore.get('etsyApiKey');
    if (!value) throw new Error('Save the Etsy keystring before connecting the shop.');
    return value;
  }

  async connect() {
    const redirectUri = normalizeRedirectUri(this.settingsStore.get().etsyRedirectUri);
    const verifier = base64Url(crypto.randomBytes(48));
    const challenge = base64Url(crypto.createHash('sha256').update(verifier).digest());
    const state = base64Url(crypto.randomBytes(24));
    const authorization = new URL(AUTHORIZE_URL);
    authorization.search = new URLSearchParams({
      response_type: 'code', redirect_uri: redirectUri, scope: 'listings_r listings_w shops_r',
      client_id: this.clientId, state, code_challenge: challenge, code_challenge_method: 'S256',
    }).toString();
    this.pending = { verifier, state, redirectUri, createdAt: Date.now() };
    await shell.openExternal(authorization.href);
    return { pending: true, redirectUri };
  }

  async complete(callbackUrl) {
    if (!this.pending) throw new Error('Start Etsy authorization again before completing the callback.');
    if (Date.now() - this.pending.createdAt > 10 * 60 * 1000) {
      this.pending = null;
      throw new Error('Etsy authorization expired. Start the connection again.');
    }
    let callback;
    try { callback = new URL(String(callbackUrl || '').trim()); } catch (_) {
      throw new Error('Paste the complete HTTPS URL from the browser address bar.');
    }
    const expected = new URL(this.pending.redirectUri);
    if (callback.origin !== expected.origin || callback.pathname !== expected.pathname) {
      throw new Error(`Callback URL must begin with ${this.pending.redirectUri}`);
    }
    if (callback.searchParams.get('state') !== this.pending.state) {
      throw new Error('OAuth state verification failed. Start the connection again.');
    }
    const code = callback.searchParams.get('code');
    if (!code) throw new Error(callback.searchParams.get('error_description') || 'Callback URL has no authorization code.');
    const tokenResponse = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code', client_id: this.clientId,
        redirect_uri: this.pending.redirectUri, code, code_verifier: this.pending.verifier,
      }),
    });
    const token = await tokenResponse.json();
    if (!tokenResponse.ok) throw new Error(token.error_description || token.error || 'Token exchange failed.');
    token.obtained_at = Date.now();
    this.secretStore.set('etsyAccessToken', JSON.stringify(token));
    this.pending = null;
    return { connected: true };
  }
}

module.exports = { AUTHORIZE_URL, EtsyOAuth, base64Url, normalizeRedirectUri };
