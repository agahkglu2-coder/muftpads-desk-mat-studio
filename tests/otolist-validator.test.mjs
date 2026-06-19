import test from 'node:test';
import assert from 'node:assert/strict';
import { getProfile } from '../src/core/seo/profiles.mjs';
import { normalizeListingResult } from '../src/core/seo/validator.mjs';

function baseResult(overrides = {}) {
  return {
    analysis: {
      designTheme: 'Botanical night garden',
      primaryBuyerIntent: 'Aesthetic desk setup',
      primaryQuery: 'botanical desk mat',
      supportingQueries: ['dark floral mouse pad', 'nature desk decor'],
      unsupportedClaims: [],
    },
    keywordEvidence: [],
    ipRisk: {
      riskLevel: 'none',
      possibleProtectedReferences: [],
      evidence: [],
      safeGenericAlternative: '',
      licensedReferenceAlternative: '',
    },
    visualScan: {
      scanConfidence: 90,
      ocrConfidence: 80,
      detectedText: [],
      visualMotifs: ['flowers'],
      styleSignals: ['dark botanical'],
      evidenceRegions: ['full image'],
      thumbnailWarnings: [],
      needsHumanReview: false,
    },
    listing: {
      title: 'Desk Mat with Dark Botanical Floral Artwork for Gaming Setups',
      tags: [
        'botanical desk mat', 'dark floral decor', 'gaming desk setup', 'nature mouse pad',
        'aesthetic workspace', 'large desk pad', 'office desk decor', 'floral mouse pad',
        'moody botanical', 'gamer desk decor', 'desk setup gift', 'plant lover gift',
        'extended mouse pad',
      ],
      description: [
        'This botanical desk mat brings a dark floral mood to an aesthetic gaming or office setup.',
        '',
        'PRODUCT DETAILS',
        '- Muftpads',
        '- 100% Neoprene',
        '- 3mm thickness',
        '- Micro-fiber surface',
        '- Non-slip rubber base',
        '- Stitched edges',
        '',
        ...Array.from({ length: 190 }, (_, index) => `Useful detail ${index + 1}.`),
      ].join('\n'),
    },
    qualityScores: {
      searchRelevance: 0,
      marketEvidence: 0,
      clickReadiness: 0,
      conversionReadiness: 0,
    },
    audit: { warnings: [], fixesApplied: [] },
    etsySetup: {
      categorySuggestion: 'Mouse Pads',
      attributeSuggestions: ['Black', 'Floral'],
      photoChecklist: ['Main mockup', 'Close-up', 'Scale', 'Care', 'Lifestyle'],
    },
    ...overrides,
  };
}

test('repairs a 12-tag response to exactly 13 tags', () => {
  const parsed = baseResult();
  parsed.listing.tags = parsed.listing.tags.slice(0, 12);
  const result = normalizeListingResult(parsed, getProfile('deskMat'), 'deskMat', []);
  assert.equal(result.tags.length, 13);
  assert.ok(result.audit.fixesApplied.some((item) => item.includes('fallback tag')));
});

test('adds verified Muftpads facts when the model omits them', () => {
  const parsed = baseResult();
  parsed.listing.description = 'A desk mat for gaming and office use.\n\n- Easy to style.'.repeat(50);
  const result = normalizeListingResult(parsed, getProfile('deskMat'), 'deskMat', []);
  assert.match(result.description, /Muftpads/);
  assert.match(result.description, /100% Neoprene/);
  assert.match(result.description, /3mm thickness/);
});

test('does not award market evidence for visual-only phrases', () => {
  const result = normalizeListingResult(baseResult(), getProfile('deskMat'), 'deskMat', [
    { phrase: 'floral desk mat', source: 'visual', profile: 'deskMat' },
  ]);
  assert.equal(result.qualityScores.marketEvidence, 0);
});

test('awards market evidence for sourced keyword research', () => {
  const result = normalizeListingResult(baseResult(), getProfile('deskMat'), 'deskMat', [
    {
      phrase: 'botanical desk mat',
      source: 'erank',
      profile: 'deskMat',
      demand: 1200,
      competition: 9000,
      trend: 'stable',
    },
  ]);
  assert.ok(result.qualityScores.marketEvidence >= 30);
});

test('flags unsupported tshirt material claims', () => {
  const parsed = baseResult({
    listing: {
      title: 'Graphic T-Shirt with Retro Botanical Night Garden Artwork',
      tags: baseResult().listing.tags,
      description: `${baseResult().listing.description}\n100% cotton shirt.`,
    },
  });
  const result = normalizeListingResult(parsed, getProfile('tshirt'), 'tshirt', []);
  assert.ok(result.analysis.unsupportedClaims.includes('100% cotton'));
});
