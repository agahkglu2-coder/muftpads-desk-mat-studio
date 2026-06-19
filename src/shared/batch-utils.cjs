const fs = require('node:fs');
const path = require('node:path');

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg']);
const MOCKUP_EXTENSIONS = new Set(['.psd']);

function walkDirectory(directoryPath, allowedExtensions, bucket = []) {
  const entries = fs.readdirSync(directoryPath, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(directoryPath, entry.name);

    if (entry.isDirectory()) {
      walkDirectory(fullPath, allowedExtensions, bucket);
      continue;
    }

    const extension = path.extname(entry.name).toLowerCase();

    if (allowedExtensions.has(extension)) {
      bucket.push(fullPath);
    }
  }

  return bucket;
}

function discoverFiles(directoryPath, allowedExtensions) {
  if (!directoryPath) {
    return [];
  }

  if (!fs.existsSync(directoryPath)) {
    throw new Error(`Directory not found: ${directoryPath}`);
  }

  return walkDirectory(directoryPath, allowedExtensions).sort((left, right) =>
    left.localeCompare(right),
  );
}

function slugifyBaseName(filePath) {
  const baseName = path.basename(filePath, path.extname(filePath));

  return baseName
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'untitled';
}

function buildJobMatrix(mockupPaths, designPaths) {
  const jobs = [];

  for (const designPath of designPaths) {
    for (const mockupPath of mockupPaths) {
      jobs.push({
        designPath,
        mockupPath,
        designSlug: slugifyBaseName(designPath),
        mockupSlug: slugifyBaseName(mockupPath),
      });
    }
  }

  return jobs;
}

function resolveOutputPath({
  designSlug,
  mockupSlug,
  outputDir,
  extension,
  overwrite = false,
}) {
  const safeExtension = extension.startsWith('.') ? extension : `.${extension}`;
  const rootName = `${designSlug}__${mockupSlug}`;
  let candidateName = `${rootName}${safeExtension}`;
  let candidatePath = path.join(outputDir, candidateName);
  let suffix = 2;

  if (overwrite) {
    return candidatePath;
  }

  while (fs.existsSync(candidatePath)) {
    candidateName = `${rootName}-${suffix}${safeExtension}`;
    candidatePath = path.join(outputDir, candidateName);
    suffix += 1;
  }

  return candidatePath;
}

module.exports = {
  IMAGE_EXTENSIONS,
  MOCKUP_EXTENSIONS,
  buildJobMatrix,
  discoverFiles,
  resolveOutputPath,
  slugifyBaseName,
};

