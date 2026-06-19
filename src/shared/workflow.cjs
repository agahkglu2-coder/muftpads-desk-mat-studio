const PRODUCT_STAGES = [
  'competitors_collected', 'research_ready', 'prompt_ready', 'awaiting_design',
  'design_validated', 'mockups_ready', 'seo_ready', 'awaiting_approval', 'approved', 'etsy_draft',
];

function canTransition(from, to) {
  const fromIndex = PRODUCT_STAGES.indexOf(from);
  const toIndex = PRODUCT_STAGES.indexOf(to);
  return fromIndex >= 0 && toIndex >= 0 && (toIndex === fromIndex || toIndex === fromIndex + 1);
}

function assertTransition(from, to) {
  if (!canTransition(from, to)) throw new Error(`Invalid workflow transition: ${from} -> ${to}`);
  return true;
}

module.exports = { PRODUCT_STAGES, canTransition, assertTransition };
