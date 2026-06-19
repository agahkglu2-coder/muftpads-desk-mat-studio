const MAX_TITLE_CHARS = 140;
const MAX_TITLE_WORDS = 15;
const MAX_TAGS = 13;
const MAX_TAG_CHARS = 20;
const EVIDENCE_SOURCES = new Set(['visual', 'seller-hint', 'profile', 'etsy-autocomplete', 'etsy-stats', 'erank', 'marmalead', 'manual']);

export function normalizeListingResult(parsed, cfg, productProfile, suppliedEvidence = []) {
  const sourceListing = parsed?.listing || parsed || {};
  const warnings = asStringArray(parsed?.audit?.warnings || parsed?.seoAudit?.warnings);
  const fixesApplied = asStringArray(parsed?.audit?.fixesApplied || parsed?.seoAudit?.fixesApplied);
  let title = String(sourceListing.title || '').trim().slice(0, MAX_TITLE_CHARS);
  let tags = dedupeTags(asStringArray(sourceListing.tags).map(cleanTag).filter(Boolean)).slice(0, MAX_TAGS);
  let description = String(sourceListing.description || '').trim();

  const repaired = ensureRequiredDescriptionFacts(description, cfg);
  if (repaired !== description) {
    description = repaired;
    fixesApplied.push('Added missing verified brand or product facts.');
  }

  while (tags.length < MAX_TAGS) {
    const fallback = buildFallbackTag(cfg, tags);
    if (tags.includes(fallback)) break;
    tags.push(fallback);
    fixesApplied.push(`Added fallback tag: ${fallback}`);
  }

  const localAudit = auditListing({ title, tags, description }, cfg);
  warnings.push(...localAudit.warnings);
  fixesApplied.push(...localAudit.fixesApplied);

  const keywordEvidence = normalizeKeywordEvidence(parsed?.keywordEvidence, suppliedEvidence);
  const visualScan = normalizeVisualScan(parsed?.visualScan);
  const scores = calculateQualityScores(
    { title, tags, description },
    cfg,
    keywordEvidence,
    visualScan,
    parsed?.etsySetup,
  );

  const analysis = parsed?.analysis || {};
  const primaryQuery = String(analysis.primaryQuery || analysis.topSearchQueries?.[0] || '').trim();
  const supportingQueries = asStringArray(analysis.supportingQueries || analysis.topSearchQueries)
    .filter((query) => query.toLowerCase() !== primaryQuery.toLowerCase())
    .slice(0, 5);

  const result = {
    schemaVersion: 2,
    productProfile,
    analysis: {
      designTheme: String(analysis.designTheme || '').trim() || 'Unspecified design theme',
      primaryBuyerIntent: String(analysis.primaryBuyerIntent || '').trim() || inferPrimaryIntent(tags, cfg),
      primaryQuery,
      supportingQueries,
      topSearchQueries: [primaryQuery, ...supportingQueries].filter(Boolean),
      unsupportedClaims: [
        ...asStringArray(analysis.unsupportedClaims),
        ...findUnsupportedClaims(`${title} ${description}`, cfg),
      ].filter(Boolean),
    },
    keywordEvidence,
    ipRisk: normalizeIpRisk(parsed?.ipRisk),
    visualScan,
    listing: { title, tags, description },
    qualityScores: scores,
    audit: {
      warnings: [...new Set(warnings)].slice(0, 16),
      fixesApplied: [...new Set(fixesApplied)].slice(0, 16),
    },
    etsySetup: {
      categorySuggestion: String(parsed?.etsySetup?.categorySuggestion || cfg.categorySuggestion).trim(),
      attributeSuggestions: asStringArray(parsed?.etsySetup?.attributeSuggestions).slice(0, 12),
      photoChecklist: asStringArray(parsed?.etsySetup?.photoChecklist).slice(0, 10),
    },
  };

  result.seoAudit = {
    score: scores.searchRelevance,
    warnings: result.audit.warnings,
    fixesApplied: result.audit.fixesApplied,
  };
  result.title = title;
  result.tags = tags;
  result.description = description;
  return result;
}

export function auditListing(listing, cfg) {
  const warnings = [];
  const fixesApplied = [];
  const titleWords = splitWords(listing.title);

  if (!listing.title) warnings.push('Title is empty.');
  if (titleWords.length < 8 || titleWords.length > 14) warnings.push('Title should preferably contain 8-14 words.');
  if (titleWords.length > MAX_TITLE_WORDS) warnings.push('Title exceeds the 15-word Etsy guidance.');
  if (!containsAny(listing.title, cfg.productTerms)) warnings.push('Title should clearly state the product noun.');
  if (hasSalesLanguage(listing.title)) warnings.push('Remove sales, price, or shipping language from the title.');
  if (hasRepeatedWords(titleWords)) warnings.push('Title repeats meaningful words.');

  if (listing.tags.length !== MAX_TAGS) warnings.push('Use exactly 13 tags.');
  if (new Set(listing.tags).size !== listing.tags.length) warnings.push('Duplicate tags reduce coverage.');
  if (listing.tags.some((tag) => tag.length > MAX_TAG_CHARS)) warnings.push('One or more tags exceed 20 characters.');
  if (listing.tags.filter((tag) => splitWords(tag).length >= 2).length < 9) {
    warnings.push('Use more multi-word buyer phrases.');
  }

  const wordCount = splitWords(listing.description).length;
  const [minWords, maxWords] = cfg.descriptionWordRange;
  if (wordCount < minWords) warnings.push(`Description should contain at least ${minWords} useful words.`);
  if (wordCount > maxWords) warnings.push(`Description is longer than the preferred ${maxWords}-word limit.`);
  if (!containsAny(listing.description.slice(0, 220), cfg.productTerms)) {
    warnings.push('Description opening should contain the product phrase naturally.');
  }
  if (!/(\n-|\n\*|\n•)/.test(listing.description)) warnings.push('Use short sections or bullets for scannability.');

  const missingFacts = cfg.requiredDescriptionPhrases.filter(
    (phrase) => !listing.description.toLowerCase().includes(phrase.toLowerCase()),
  );
  if (missingFacts.length) warnings.push(`Missing verified facts: ${missingFacts.join(', ')}`);

  const unsupported = findUnsupportedClaims(`${listing.title} ${listing.description}`, cfg);
  if (unsupported.length) warnings.push(`Unsupported claim risk: ${unsupported.join(', ')}`);
  if (!warnings.length) fixesApplied.push('Deterministic listing checks passed.');
  return { warnings, fixesApplied };
}

export function calculateQualityScores(listing, cfg, evidence = [], visualScan = {}, setup = {}) {
  let searchRelevance = 100;
  const audit = auditListing(listing, cfg);
  searchRelevance -= Math.min(60, audit.warnings.length * 7);

  let marketEvidence = 0;
  for (const item of evidence) {
    if (['etsy-autocomplete', 'etsy-stats', 'erank', 'marmalead'].includes(item.source)) marketEvidence += 18;
    else if (item.source === 'manual') marketEvidence += 8;
    if (Number.isFinite(Number(item.demand))) marketEvidence += 8;
    if (Number.isFinite(Number(item.competition))) marketEvidence += 6;
    if (item.trend) marketEvidence += 4;
  }
  marketEvidence = Math.min(100, marketEvidence);

  let clickReadiness = 45;
  if ((visualScan.scanConfidence || 0) >= 75) clickReadiness += 15;
  if ((visualScan.ocrConfidence || 0) >= 70 || !(visualScan.detectedText || []).length) clickReadiness += 10;
  clickReadiness -= Math.min(35, (visualScan.thumbnailWarnings || []).length * 10);
  if (splitWords(listing.title).length >= 8 && splitWords(listing.title).length <= 14) clickReadiness += 15;

  let conversionReadiness = 45;
  const descriptionWords = splitWords(listing.description).length;
  if (descriptionWords >= cfg.descriptionWordRange[0] && descriptionWords <= cfg.descriptionWordRange[1]) {
    conversionReadiness += 25;
  }
  if ((setup?.photoChecklist || []).length >= 5) conversionReadiness += 15;
  if (cfg.requiredDescriptionPhrases.every((phrase) => listing.description.toLowerCase().includes(phrase.toLowerCase()))) {
    conversionReadiness += 15;
  }

  return {
    searchRelevance: clamp(searchRelevance),
    marketEvidence: clamp(marketEvidence),
    clickReadiness: clamp(clickReadiness),
    conversionReadiness: clamp(conversionReadiness),
  };
}

function normalizeKeywordEvidence(aiEvidence, suppliedEvidence) {
  const supplied = Array.isArray(suppliedEvidence) ? suppliedEvidence : [];
  const allowedByPhrase = new Map(
    supplied.map((item) => [String(item.phrase || '').toLowerCase(), item]),
  );
  const normalized = [];

  for (const item of Array.isArray(aiEvidence) ? aiEvidence : []) {
    const phrase = String(item.phrase || '').trim();
    if (!phrase) continue;
    const suppliedItem = allowedByPhrase.get(phrase.toLowerCase());
    const source = suppliedItem?.source || (EVIDENCE_SOURCES.has(item.source) ? item.source : 'visual');
    normalized.push({
      phrase,
      source,
      demand: suppliedItem?.demand ?? null,
      competition: suppliedItem?.competition ?? null,
      trend: suppliedItem?.trend ?? null,
      seasonality: suppliedItem?.seasonality || '',
      buyerIntent: String(item.buyerIntent || suppliedItem?.buyerIntent || '').trim(),
      collectedAt: suppliedItem?.collectedAt || new Date().toISOString(),
    });
  }

  return dedupeBy(normalized.concat(supplied), (item) => String(item.phrase || '').toLowerCase()).slice(0, 30);
}

function ensureRequiredDescriptionFacts(description, cfg) {
  const missing = cfg.requiredDescriptionPhrases.filter(
    (phrase) => !description.toLowerCase().includes(phrase.toLowerCase()),
  );
  if (!missing.length) return description;
  const facts = cfg.verifiedFacts.join(', ');
  const section = `\n\nPRODUCT DETAILS\n- ${facts}`;
  return `${description.trim()}${section}`.trim();
}

function normalizeIpRisk(ipRisk = {}) {
  const riskLevel = ['none', 'possible', 'likely'].includes(ipRisk.riskLevel) ? ipRisk.riskLevel : 'none';
  return {
    riskLevel,
    possibleProtectedReferences: asStringArray(ipRisk.possibleProtectedReferences).slice(0, 8),
    evidence: asStringArray(ipRisk.evidence).slice(0, 8),
    safeGenericAlternative: String(ipRisk.safeGenericAlternative || '').trim(),
    licensedReferenceAlternative: String(ipRisk.licensedReferenceAlternative || '').trim(),
  };
}

function normalizeVisualScan(scan = {}) {
  return {
    scanConfidence: clamp(Number(scan.scanConfidence) || 0),
    ocrConfidence: clamp(Number(scan.ocrConfidence) || 0),
    detectedText: asStringArray(scan.detectedText).slice(0, 12),
    visualMotifs: asStringArray(scan.visualMotifs).slice(0, 12),
    styleSignals: asStringArray(scan.styleSignals).slice(0, 12),
    evidenceRegions: asStringArray(scan.evidenceRegions).slice(0, 12),
    thumbnailWarnings: asStringArray(scan.thumbnailWarnings).slice(0, 8),
    needsHumanReview: Boolean(scan.needsHumanReview),
  };
}

function cleanTag(tag) {
  return String(tag).toLowerCase().replace(/[^\p{L}\p{N}\s'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 20);
}
function buildFallbackTag(cfg, existing) {
  return cfg.seedLibrary.find((tag) => !existing.includes(tag) && tag.length <= 20) || cfg.fallbackTag;
}
function dedupeTags(tags) {
  return dedupeBy(tags, (tag) => tag.toLowerCase());
}
function dedupeBy(items, keyFn) {
  const seen = new Set();
  return items.filter((item) => {
    const key = keyFn(item);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function asStringArray(value) {
  return Array.isArray(value) ? value.map((item) => String(item).trim()).filter(Boolean) : [];
}
function splitWords(text) {
  return String(text).toLowerCase().match(/[a-z0-9]+/g) || [];
}
function containsAny(text, terms) {
  const lower = String(text).toLowerCase();
  return terms.some((term) => lower.includes(term.toLowerCase()));
}
function hasSalesLanguage(text) {
  return /\b(sale|discount|free shipping|shipping|on sale|cheap|clearance|coupon|\$\d+)\b/i.test(text);
}
function hasRepeatedWords(words) {
  const meaningful = words.filter((word) => word.length > 2);
  return new Set(meaningful).size < meaningful.length;
}
function findUnsupportedClaims(text, cfg) {
  const lower = String(text).toLowerCase();
  return cfg.unsupportedClaims.filter((claim) => lower.includes(claim.toLowerCase()));
}
function inferPrimaryIntent(tags, cfg) {
  return tags.find((tag) => !cfg.productTerms.includes(tag)) || cfg.fallbackTag;
}
function clamp(value) {
  return Math.max(0, Math.min(100, Math.round(value)));
}
