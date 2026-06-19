export function buildVisualScanPrompt(cfg, labels, detailPass = false) {
  return `Analyze this ${cfg.productDescription} visual carefully for listing evidence.

Image labels:
${labels}

This is ${detailPass ? 'a detail pass using selected crops' : 'the first pass using full product images'}.

Rules:
- Transcribe visible text exactly when legible and report OCR confidence.
- Assess Etsy thumbnail readability, crop safety, product visibility, contrast, collage use, and placeholder/unfinished-product risk.
- Tie important observations to image labels in evidenceRegions.
- Distinguish generic visual motifs from possible protected manga, anime, game, movie, celebrity, logo, or franchise references.
- Never collapse an uncertain reference into a generic label. Use calibrated wording such as "possible Vagabond / Musashi manga reference".
- Do not decide legal infringement. Identify risk signals and evidence.
- Set needsDetailScan when text, faces, panels, logos, or signatures need closer inspection.`;
}

export function buildListingPrompt({
  cfg,
  keywordHint,
  visualScan,
  keywordEvidence,
  rightsConfirmed,
  primaryQueryConflicts,
}) {
  const evidenceLines = keywordEvidence.length
    ? keywordEvidence.map((item) => `- ${item.phrase} [source=${item.source}]`).join('\n')
    : '- No measured market evidence was supplied. Do not claim demand, trend, search volume, or low competition.';

  return `Create an English Etsy listing for a physical ${cfg.productDescription}.

ETSY OPERATING RULES:
- Use a clear, buyer-readable title with 8-14 words and the product noun near the start.
- Use no more than three objective descriptors in the title. Move gift, recipient, and occasion language to tags unless essential.
- Produce exactly 13 unique tags, each 20 characters or fewer. Distribute them across motif, audience, style, use case, mood, and occasion.
- Category and attributes act as query-matching signals. Avoid wasting standalone tags on exact category/attribute duplicates.
- Use one primary query and 3-5 supporting queries.
- Description length must be ${cfg.descriptionWordRange[0]}-${cfg.descriptionWordRange[1]} words.
- Description order: natural keyword opening, buyer benefit/use, verified product details, care, ordering/processing note, brand close.
- Use readable short sections and hyphen bullets. Do not copy the title verbatim.
- Never invent market demand, competition, trend data, materials, printing method, fit, shipping speed, or production claims.

PROFILE FACTS:
- Brand: ${cfg.brand}
- Product: ${cfg.productDescription}
- Verified facts: ${cfg.verifiedFacts.join('; ')}
- Required phrases: ${cfg.requiredDescriptionPhrases.join('; ')}
- Unsupported claims: ${cfg.unsupportedClaims.join('; ')}
- Default category: ${cfg.categorySuggestion}

SELLER KEYWORD HINT:
${keywordHint || 'None'}

ALLOWED KEYWORD EVIDENCE:
${evidenceLines}

VISUAL EVIDENCE:
${JSON.stringify(visualScan, null, 2)}

PRIMARY QUERY CONFLICTS IN THIS SHOP:
${primaryQueryConflicts.length ? primaryQueryConflicts.join(', ') : 'None recorded'}

IP POLICY:
- Protected names must not appear in the default title, tags, or description.
- Seller rights confirmed: ${rightsConfirmed ? 'yes' : 'no'}.
- Even when rights are confirmed, keep the default listing generic-safe. Put protected wording only in licensedReferenceAlternative.

SCORING:
- qualityScores are readiness estimates, not Etsy ranking predictions.
- marketEvidence must be low when no external evidence is supplied.
- Self-audit and repair the listing before returning it.`;
}
