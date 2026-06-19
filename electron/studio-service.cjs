const fs = require('node:fs');
const path = require('node:path');
const { nativeImage } = require('electron');
const { pathToFileURL } = require('node:url');
const { assertTransition } = require('../src/shared/workflow.cjs');
const { validateDesign } = require('../src/shared/design-validator.cjs');

const RESEARCH_SCHEMA = {
  type: 'object', additionalProperties: false,
  properties: {
    themes: { type: 'array', items: { type: 'string' } },
    colorDirections: { type: 'array', items: { type: 'string' } },
    audiences: { type: 'array', items: { type: 'string' } },
    marketGaps: { type: 'array', items: { type: 'string' } },
    avoidElements: { type: 'array', items: { type: 'string' } },
    recommendedConcept: { type: 'string' },
    rationale: { type: 'string' },
  },
  required: ['themes', 'colorDirections', 'audiences', 'marketGaps', 'avoidElements', 'recommendedConcept', 'rationale'],
};

function buildResearchPrompt(listings) {
  const compact = listings.slice(0, 40).map((item) => ({
    title: item.title, tags: item.tags, price: item.price, description: String(item.description || '').slice(0, 600),
  }));
  return `Analyze this Etsy desk mat competitor set and find an original market opportunity.\n\n${JSON.stringify(compact)}\n\nDo not reproduce a competitor composition. Do not use brands, franchise names, characters, artist names, logos, or protected phrases. Extract only abstract themes, palettes, audiences, and unmet buyer intent. The recommended concept must be visually distinct and suitable for a premium Muftpads desk mat.`;
}

function buildChatGptPrompt(brief, profile) {
  return [
    `Create an original premium desk mat print design at ${profile.widthPx}x${profile.heightPx}px (${profile.dpi} DPI target).`,
    `Concept: ${brief.recommendedConcept}`,
    `Color direction: ${(brief.colorDirections || []).join(', ')}.`,
    `Audience and mood: ${(brief.audiences || []).join(', ')}; ${(brief.themes || []).join(', ')}.`,
    `Keep critical details at least ${profile.safeAreaPx}px from every edge and extend background through a ${profile.bleedPx}px bleed area.`,
    'Use a wide composition designed specifically for a desk mat, with a clear focal hierarchy and balanced negative space.',
    `Strictly exclude: ${(brief.avoidElements || []).join(', ') || 'brands, logos, protected characters, signatures, and copied compositions'}.`,
    'No product mockup, no desk scene, no border, no watermark. Return only the flat print artwork.',
  ].join('\n');
}

function prepareImage(filePath, maxDimension = 1568, maxBytes = 4 * 1024 * 1024) {
  const image = nativeImage.createFromPath(filePath);
  if (image.isEmpty()) throw new Error(`Image could not be opened: ${filePath}`);
  const original = image.getSize();
  const scale = Math.min(1, maxDimension / Math.max(original.width, original.height));
  let current = scale < 1 ? image.resize({
    width: Math.max(1, Math.round(original.width * scale)),
    height: Math.max(1, Math.round(original.height * scale)),
    quality: 'best',
  }) : image;
  let quality = 88;
  let bytes = current.toJPEG(quality);
  while (bytes.length > maxBytes && quality >= 50) {
    quality -= 8;
    bytes = current.toJPEG(quality);
  }
  if (bytes.length > maxBytes) throw new Error(`Prepared image exceeds 4MB: ${path.basename(filePath)}`);
  return { mediaType: 'image/jpeg', data: bytes.toString('base64'), label: path.basename(filePath) };
}

class StudioService {
  constructor({ database, settingsStore, secretStore, batchRunner, etsyClient, anthropicClient, publisher }) {
    Object.assign(this, { database, settingsStore, secretStore, batchRunner, etsyClient, anthropicClient, publisher });
    this.seoModules = null;
  }

  async loadSeoModules() {
    if (this.seoModules) return this.seoModules;
    const root = path.join(__dirname, '..', 'src', 'core', 'seo');
    const [profiles, prompts, schemas, validator] = await Promise.all([
      import(pathToFileURL(path.join(root, 'profiles.mjs')).href),
      import(pathToFileURL(path.join(root, 'prompts.mjs')).href),
      import(pathToFileURL(path.join(root, 'schemas.mjs')).href),
      import(pathToFileURL(path.join(root, 'validator.mjs')).href),
    ]);
    this.seoModules = { profiles, prompts, schemas, validator };
    return this.seoModules;
  }

  getState() {
    return {
      batches: this.database.listBatches(),
      products: this.database.listProducts(),
      jobs: this.database.listJobs(),
      settings: this.settingsStore.get(),
      secrets: this.secretStore.status(),
    };
  }

  createBatch(name) {
    const batch = this.database.createBatch(name);
    const product = this.database.createProduct({ batchId: batch.id, name: `${batch.name} concept` });
    return { batch, product };
  }

  async collectCompetitors({ batchId, urls }) {
    const collected = await this.etsyClient.collect((urls || []).filter(Boolean));
    this.database.saveCompetitors(batchId, collected.listings);
    return collected;
  }

  async analyzeResearch({ productId }) {
    const product = this.database.getProduct(productId);
    const listings = this.database.listCompetitors(product.batch_id);
    if (!listings.length) throw new Error('Collect at least one competitor listing first.');
    const profile = this.settingsStore.get().productionProfile;
    if (!(profile.widthPx > 0) || !(profile.heightPx > 0)) {
      throw new Error('Configure the manufacturer production width and height before creating a design prompt.');
    }
    const brief = await this.anthropicClient.structured({
      prompt: buildResearchPrompt(listings), schema: RESEARCH_SCHEMA, maxTokens: 2400,
    });
    assertTransition(product.stage, 'research_ready');
    this.database.updateProduct(productId, { stage: 'research_ready', brief });
    const prompt = buildChatGptPrompt(brief, profile);
    assertTransition('research_ready', 'prompt_ready');
    this.database.updateProduct(productId, { stage: 'prompt_ready', prompt });
    assertTransition('prompt_ready', 'awaiting_design');
    return this.database.updateProduct(productId, { stage: 'awaiting_design' });
  }

  importDesign({ productId, filePath }) {
    const product = this.database.getProduct(productId);
    if (product.stage !== 'awaiting_design') throw new Error('Product is not waiting for a design.');
    const validation = validateDesign(filePath, this.settingsStore.get().productionProfile);
    if (!validation.valid) return this.database.updateProduct(productId, { designPath: filePath, validation });
    assertTransition(product.stage, 'design_validated');
    return this.database.updateProduct(productId, { stage: 'design_validated', designPath: filePath, validation, error: '' });
  }

  async renderMockups({ productId, templatePaths }) {
    const product = this.database.getProduct(productId);
    if (product.stage !== 'design_validated') throw new Error('Validate the design before rendering mockups.');
    const baseOutput = this.settingsStore.get().outputDir;
    if (!baseOutput) throw new Error('Select an output folder in Settings.');
    const outputDir = path.join(baseOutput, product.id);
    const result = await this.withJob(productId, 'render-mockups', { templatePaths, outputDir }, () =>
      this.batchRunner.renderProduct({
        productId: product.id, designPath: product.designPath, templatePaths, outputDir,
        format: this.settingsStore.get().format, jpegQuality: this.settingsStore.get().jpegQuality,
      }));
    assertTransition(product.stage, 'mockups_ready');
    return this.database.updateProduct(productId, { stage: 'mockups_ready', mockups: result.outputs, error: '' });
  }

  async generateListing({ productId, keywordSeeds = [] }) {
    const product = this.database.getProduct(productId);
    if (product.stage !== 'mockups_ready') throw new Error('Render mockups before generating the listing.');
    const modules = await this.loadSeoModules();
    const cfg = modules.profiles.getProfile('deskMat');
    const imagePaths = [product.designPath, ...(product.mockups || []).map((item) => item.outputPath)].filter(Boolean).slice(0, 8);
    const images = imagePaths.map((filePath) => prepareImage(filePath));
    const visualPrompt = modules.prompts.buildVisualScanPrompt(cfg, images.map((item) => item.label).join('\n'), false);
    const visualScan = await this.withJob(productId, 'visual-scan', { imagePaths }, () =>
      this.anthropicClient.structured({
        images, prompt: visualPrompt, schema: modules.schemas.VISUAL_SCAN_SCHEMA, maxTokens: 2400,
      }));
    const evidence = keywordSeeds.filter(Boolean).map((phrase) => ({
      phrase, profile: 'deskMat', source: 'manual', demand: null, competition: null,
      trend: null, seasonality: '', buyerIntent: '', collectedAt: new Date().toISOString(),
    }));
    const listingPrompt = modules.prompts.buildListingPrompt({
      cfg, keywordHint: keywordSeeds.join(', '), visualScan, keywordEvidence: evidence,
      rightsConfirmed: false, primaryQueryConflicts: [],
    });
    const parsed = await this.withJob(productId, 'generate-listing', { keywordSeeds }, () =>
      this.anthropicClient.structured({
        images, prompt: listingPrompt, schema: modules.schemas.LISTING_OUTPUT_SCHEMA, maxTokens: 5200,
      }));
    parsed.visualScan = { ...parsed.visualScan, ...visualScan };
    const normalized = modules.validator.normalizeListingResult(parsed, cfg, 'deskMat', evidence);
    const protectedReferences = normalized.visualScan?.possibleProtectedReferences || [];
    const compliance = {
      blocked: protectedReferences.length > 0 || normalized.visualScan?.needsHumanReview === true,
      protectedReferences,
      evidence: normalized.visualScan?.ipEvidence || [],
      reason: protectedReferences.length ? 'Possible protected references require a new original design.' : '',
    };
    assertTransition(product.stage, 'seo_ready');
    this.database.updateProduct(productId, { stage: 'seo_ready', listing: normalized, compliance });
    assertTransition('seo_ready', 'awaiting_approval');
    return this.database.updateProduct(productId, { stage: 'awaiting_approval' });
  }

  approve(productId) {
    const product = this.database.getProduct(productId);
    if (product.stage !== 'awaiting_approval') throw new Error('Product is not ready for final approval.');
    if (product.compliance?.blocked) throw new Error(product.compliance.reason || 'Compliance review blocks approval.');
    assertTransition(product.stage, 'approved');
    return this.database.updateProduct(productId, { stage: 'approved' });
  }

  saveListingEdits(productId, patch) {
    const product = this.database.getProduct(productId);
    if (!['awaiting_approval', 'approved'].includes(product.stage)) {
      throw new Error('Listing can only be edited during final review.');
    }
    const current = product.listing || {};
    const listing = { ...(current.listing || current), ...patch };
    const next = current.listing ? { ...current, listing } : listing;
    return this.database.updateProduct(productId, { listing: next });
  }

  publish(productId) {
    const product = this.database.getProduct(productId);
    return this.withJob(productId, 'publish-etsy-draft', {}, () =>
      this.publisher.createDraft(product, this.settingsStore.get().listingTemplate));
  }

  async withJob(productId, type, payload, action) {
    const job = this.database.enqueueJob(productId, type, payload);
    this.database.startJob(job.id);
    try {
      const result = await action();
      this.database.finishJob(job.id, 'completed');
      return result;
    } catch (error) {
      this.database.finishJob(job.id, 'error', error.message);
      this.database.updateProduct(productId, { error: error.message });
      throw error;
    }
  }
}

module.exports = { RESEARCH_SCHEMA, StudioService, buildChatGptPrompt, buildResearchPrompt, prepareImage };
