const fs = require('node:fs');
const path = require('node:path');
const { safeStorage } = require('electron');

class SecretStore {
  constructor(app) {
    this.filePath = path.join(app.getPath('userData'), 'desk-mat-secrets.json');
  }

  readAll() {
    if (!fs.existsSync(this.filePath)) return {};
    try {
      return JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
    } catch (_) {
      return {};
    }
  }

  set(name, value) {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error('Operating-system encryption is not available. Secret was not saved.');
    }
    const all = this.readAll();
    if (value) all[name] = safeStorage.encryptString(String(value)).toString('base64');
    else delete all[name];
    fs.writeFileSync(this.filePath, JSON.stringify(all, null, 2), 'utf8');
  }

  get(name) {
    const encoded = this.readAll()[name];
    if (!encoded || !safeStorage.isEncryptionAvailable()) return '';
    return safeStorage.decryptString(Buffer.from(encoded, 'base64'));
  }

  status() {
    const all = this.readAll();
    return {
      anthropicConfigured: Boolean(all.anthropicApiKey),
      etsyConfigured: Boolean((all.etsyKeystring || all.etsyApiKey) && all.etsySharedSecret),
      etsyConnected: Boolean(all.etsyAccessToken),
    };
  }
}

module.exports = { SecretStore };
