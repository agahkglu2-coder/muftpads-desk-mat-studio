const stringArray = {
  type: 'array',
  items: { type: 'string' },
};

const scoreProperties = {
  searchRelevance: { type: 'integer' },
  marketEvidence: { type: 'integer' },
  clickReadiness: { type: 'integer' },
  conversionReadiness: { type: 'integer' },
};

export const LISTING_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    analysis: {
      type: 'object',
      additionalProperties: false,
      properties: {
        designTheme: { type: 'string' },
        primaryBuyerIntent: { type: 'string' },
        primaryQuery: { type: 'string' },
        supportingQueries: stringArray,
        unsupportedClaims: stringArray,
      },
      required: ['designTheme', 'primaryBuyerIntent', 'primaryQuery', 'supportingQueries', 'unsupportedClaims'],
    },
    keywordEvidence: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          phrase: { type: 'string' },
          source: { type: 'string' },
          buyerIntent: { type: 'string' },
        },
        required: ['phrase', 'source', 'buyerIntent'],
      },
    },
    ipRisk: {
      type: 'object',
      additionalProperties: false,
      properties: {
        riskLevel: { type: 'string', enum: ['none', 'possible', 'likely'] },
        possibleProtectedReferences: stringArray,
        evidence: stringArray,
        safeGenericAlternative: { type: 'string' },
        licensedReferenceAlternative: { type: 'string' },
      },
      required: [
        'riskLevel', 'possibleProtectedReferences', 'evidence',
        'safeGenericAlternative', 'licensedReferenceAlternative',
      ],
    },
    visualScan: {
      type: 'object',
      additionalProperties: false,
      properties: {
        scanConfidence: { type: 'integer' },
        ocrConfidence: { type: 'integer' },
        detectedText: stringArray,
        visualMotifs: stringArray,
        styleSignals: stringArray,
        evidenceRegions: stringArray,
        thumbnailWarnings: stringArray,
        needsHumanReview: { type: 'boolean' },
      },
      required: [
        'scanConfidence', 'ocrConfidence', 'detectedText', 'visualMotifs',
        'styleSignals', 'evidenceRegions', 'thumbnailWarnings', 'needsHumanReview',
      ],
    },
    listing: {
      type: 'object',
      additionalProperties: false,
      properties: {
        title: { type: 'string' },
        tags: stringArray,
        description: { type: 'string' },
      },
      required: ['title', 'tags', 'description'],
    },
    qualityScores: {
      type: 'object',
      additionalProperties: false,
      properties: scoreProperties,
      required: Object.keys(scoreProperties),
    },
    audit: {
      type: 'object',
      additionalProperties: false,
      properties: {
        warnings: stringArray,
        fixesApplied: stringArray,
      },
      required: ['warnings', 'fixesApplied'],
    },
    etsySetup: {
      type: 'object',
      additionalProperties: false,
      properties: {
        categorySuggestion: { type: 'string' },
        attributeSuggestions: stringArray,
        photoChecklist: stringArray,
      },
      required: ['categorySuggestion', 'attributeSuggestions', 'photoChecklist'],
    },
  },
  required: [
    'analysis', 'keywordEvidence', 'ipRisk', 'visualScan', 'listing',
    'qualityScores', 'audit', 'etsySetup',
  ],
};

export const VISUAL_SCAN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    scanConfidence: { type: 'integer' },
    ocrConfidence: { type: 'integer' },
    detectedText: stringArray,
    visualMotifs: stringArray,
    styleSignals: stringArray,
    possibleProtectedReferences: stringArray,
    ipEvidence: stringArray,
    evidenceRegions: stringArray,
    thumbnailWarnings: stringArray,
    needsDetailScan: { type: 'boolean' },
    needsHumanReview: { type: 'boolean' },
    safeGenericSummary: { type: 'string' },
    licensedReferenceSummary: { type: 'string' },
  },
  required: [
    'scanConfidence', 'ocrConfidence', 'detectedText', 'visualMotifs',
    'styleSignals', 'possibleProtectedReferences', 'ipEvidence', 'evidenceRegions',
    'thumbnailWarnings', 'needsDetailScan', 'needsHumanReview',
    'safeGenericSummary', 'licensedReferenceSummary',
  ],
};
