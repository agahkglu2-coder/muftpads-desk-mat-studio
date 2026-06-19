const KEYWORD_SCORES = [
  { pattern: /your\s*design/i, bonus: 160 },
  { pattern: /\bdesign\b/i, bonus: 120 },
  { pattern: /\bscreen\b/i, bonus: 95 },
  { pattern: /\bplace\b/i, bonus: 70 },
  { pattern: /\bart\b/i, bonus: 60 },
];

const NAME_PENALTIES = [
  { pattern: /gemini/i, penalty: 85 },
  { pattern: /chatgpt/i, penalty: 85 },
  { pattern: /midjourney/i, penalty: 85 },
  { pattern: /generated/i, penalty: 55 },
];

function scoreName(name) {
  let score = 0;

  for (const { pattern, bonus } of KEYWORD_SCORES) {
    if (pattern.test(name || '')) {
      score = Math.max(score, bonus);
    }
  }

  for (const { pattern, penalty } of NAME_PENALTIES) {
    if (pattern.test(name || '')) {
      score -= penalty;
    }
  }

  return score;
}

function scoreCandidate(candidate) {
  const keywordScore = scoreName(candidate.name);
  const areaScore = Math.log10(Math.max(candidate.area || 1, 1)) * 10;
  const depthPenalty = Math.max(candidate.depth || 0, 0) * 2;

  return keywordScore + areaScore - depthPenalty;
}

function resolveLayerSelection(candidates, overrideId) {
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return {
      selected: null,
      ambiguous: false,
      scoredCandidates: [],
    };
  }

  if (overrideId) {
    const overrideCandidate = candidates.find((candidate) => candidate.id === overrideId);

    if (overrideCandidate) {
      const sortedCandidates = candidates
        .map((candidate) => ({
          ...candidate,
          score: scoreCandidate(candidate),
        }))
        .sort((left, right) => {
          if (left.id === overrideId) {
            return -1;
          }

          if (right.id === overrideId) {
            return 1;
          }

          if (right.score !== left.score) {
            return right.score - left.score;
          }

          if ((right.area || 0) !== (left.area || 0)) {
            return (right.area || 0) - (left.area || 0);
          }

          return (left.name || '').localeCompare(right.name || '');
        });

      return {
        selected: overrideCandidate,
        ambiguous: false,
        scoredCandidates: sortedCandidates,
      };
    }
  }

  const scoredCandidates = candidates
    .map((candidate) => ({
      ...candidate,
      score: scoreCandidate(candidate),
    }))
    .sort((left, right) => {
      if (right.score !== left.score) {
        return right.score - left.score;
      }

      if ((right.area || 0) !== (left.area || 0)) {
        return (right.area || 0) - (left.area || 0);
      }

      return (left.name || '').localeCompare(right.name || '');
    });

  const top = scoredCandidates[0];
  const second = scoredCandidates[1];

  return {
    selected: top || null,
    ambiguous: Boolean(second && Math.abs(top.score - second.score) < 6),
    scoredCandidates,
  };
}

module.exports = {
  KEYWORD_SCORES,
  NAME_PENALTIES,
  resolveLayerSelection,
  scoreCandidate,
  scoreName,
};
