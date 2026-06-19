import { describe, expect, it } from 'vitest';
import { getProfile } from '../src/core/seo/profiles.mjs';
import { normalizeListingResult } from '../src/core/seo/validator.mjs';

function result() {
  return {
    analysis: {
      designTheme: 'Botanical night garden', primaryBuyerIntent: 'Aesthetic desk setup',
      primaryQuery: 'botanical desk mat', supportingQueries: ['dark floral mouse pad'], unsupportedClaims: [],
    },
    keywordEvidence: [],
    ipRisk: { riskLevel: 'none', possibleProtectedReferences: [], evidence: [], safeGenericAlternative: '', licensedReferenceAlternative: '' },
    visualScan: {
      scanConfidence: 90, ocrConfidence: 80, detectedText: [], visualMotifs: ['flowers'],
      styleSignals: ['dark botanical'], evidenceRegions: ['full'], thumbnailWarnings: [], needsHumanReview: false,
    },
    listing: {
      title: 'Desk Mat with Dark Botanical Floral Artwork for Gaming Setups',
      tags: ['botanical desk mat', 'dark floral decor', 'gaming desk setup', 'nature mouse pad',
        'aesthetic workspace', 'large desk pad', 'office desk decor', 'floral mouse pad',
        'moody botanical', 'gamer desk decor', 'desk setup gift', 'plant lover gift'],
      description: 'A botanical desk mat for a dark gaming setup.\n\n- Easy to style.'.repeat(80),
    },
    qualityScores: { searchRelevance: 0, marketEvidence: 0, clickReadiness: 0, conversionReadiness: 0 },
    audit: { warnings: [], fixesApplied: [] },
    etsySetup: { categorySuggestion: 'Mouse Pads', attributeSuggestions: [], photoChecklist: [] },
  };
}

describe('ported otolist SEO validator', () => {
  it('repairs tags and required Muftpads facts', () => {
    const normalized = normalizeListingResult(result(), getProfile('deskMat'), 'deskMat', []);
    expect(normalized.tags).toHaveLength(13);
    expect(normalized.description).toMatch(/Muftpads/);
    expect(normalized.description).toMatch(/100% Neoprene/);
    expect(normalized.description).toMatch(/3mm thickness/);
  });
});
