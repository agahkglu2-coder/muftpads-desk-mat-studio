const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_SETTINGS = {
  mockupsDir: '',
  designsDir: '',
  outputDir: '',
  format: 'png',
  jpegQuality: 92,
  overwrite: false,
  etsyRedirectUri: 'https://agahkglu2-coder.github.io/muftpads-desk-mat-studio/etsy-callback.html',
  layerOverrides: {},
  productionProfile: {
    id: 'muftpads-default',
    name: 'Muftpads desk mat master',
    widthPx: 0,
    heightPx: 0,
    minWidthPx: 0,
    minHeightPx: 0,
    ratioTolerance: 0.03,
    bleedPx: 100,
    safeAreaPx: 180,
    dpi: 300,
    formats: ['.png', '.jpg', '.jpeg'],
  },
  listingTemplate: {
    version: 1,
    shopId: '',
    taxonomyId: '',
    shippingProfileId: '',
    sizePropertyId: '',
    quantity: 10,
    skuPrefix: 'MUFT-DM',
    whoMade: 'i_did',
    whenMade: 'made_to_order',
    variations: [
      { name: '7" x 9" (18x23cm)', price: '19.80' },
      { name: '12.1" x 14.5" (31x36cm)', price: '27.99' },
      { name: '12" x 18" (30x45cm)', price: '30.99' },
      { name: '12" x 22" (30x56cm)', price: '31.99' },
      { name: '16" x 32" (40x80cm)', price: '38.99' },
      { name: '15.5" x 31.5" (50x80cm)', price: '44.99' },
    ],
  },
};

function ensureDirectory(filePath) {
  const directory = path.dirname(filePath);

  if (!fs.existsSync(directory)) {
    fs.mkdirSync(directory, { recursive: true });
  }
}

class SettingsStore {
  constructor(app) {
    this.filePath = path.join(app.getPath('userData'), 'mockup-batch-settings.json');
    this.state = this.load();
  }

  load() {
    try {
      if (!fs.existsSync(this.filePath)) {
        return { ...DEFAULT_SETTINGS };
      }

      const raw = fs.readFileSync(this.filePath, 'utf8');
      return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch (error) {
      return {
        ...DEFAULT_SETTINGS,
        lastLoadError: error.message,
      };
    }
  }

  write() {
    ensureDirectory(this.filePath);
    fs.writeFileSync(this.filePath, JSON.stringify(this.state, null, 2), 'utf8');
  }

  get() {
    return {
      ...DEFAULT_SETTINGS,
      ...this.state,
      etsyRedirectUri: this.state.etsyRedirectUri || DEFAULT_SETTINGS.etsyRedirectUri,
      layerOverrides: { ...(this.state.layerOverrides || {}) },
      productionProfile: { ...DEFAULT_SETTINGS.productionProfile, ...(this.state.productionProfile || {}) },
      listingTemplate: {
        ...DEFAULT_SETTINGS.listingTemplate,
        ...(this.state.listingTemplate || {}),
        variations: this.state.listingTemplate?.variations || DEFAULT_SETTINGS.listingTemplate.variations,
      },
    };
  }

  patch(nextValues) {
    this.state = {
      ...this.get(),
      ...nextValues,
      layerOverrides: {
        ...(this.state.layerOverrides || {}),
        ...(nextValues.layerOverrides || {}),
      },
      productionProfile: {
        ...this.get().productionProfile,
        ...(nextValues.productionProfile || {}),
      },
      listingTemplate: {
        ...this.get().listingTemplate,
        ...(nextValues.listingTemplate || {}),
      },
    };

    this.write();
    return this.get();
  }

  saveLayerOverride(mockupPath, candidateId) {
    const overrides = { ...(this.state.layerOverrides || {}) };

    if (candidateId) {
      overrides[mockupPath] = candidateId;
    } else {
      delete overrides[mockupPath];
    }

    this.state = {
      ...this.get(),
      layerOverrides: overrides,
    };

    this.write();
    return this.get();
  }
}

module.exports = {
  DEFAULT_SETTINGS,
  SettingsStore,
};
