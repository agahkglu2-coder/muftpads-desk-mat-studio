const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_PRODUCTION_PROFILE = {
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
};

function readPngSize(buffer) {
  if (buffer.length < 24 || buffer.toString('hex', 0, 8) !== '89504e470d0a1a0a') return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20), format: 'png' };
}

function readJpegSize(buffer) {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) { offset += 1; continue; }
    const marker = buffer[offset + 1];
    const length = buffer.readUInt16BE(offset + 2);
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
      return { width: buffer.readUInt16BE(offset + 7), height: buffer.readUInt16BE(offset + 5), format: 'jpeg' };
    }
    if (length < 2) break;
    offset += 2 + length;
  }
  return null;
}

function validateDesign(filePath, profile = DEFAULT_PRODUCTION_PROFILE) {
  if (!filePath || !fs.existsSync(filePath)) throw new Error('Design file was not found.');
  const extension = path.extname(filePath).toLowerCase();
  const errors = [];
  const warnings = [];
  if (!(profile.widthPx > 0) || !(profile.heightPx > 0)) {
    errors.push('Configure the manufacturer production width and height before importing artwork.');
  }
  if (!profile.formats.includes(extension)) errors.push(`Unsupported design format: ${extension}`);
  const buffer = fs.readFileSync(filePath);
  const size = readPngSize(buffer) || readJpegSize(buffer);
  if (!size) errors.push('Image dimensions could not be read. Use a valid PNG or JPG.');
  if (size) {
    if (size.width < profile.minWidthPx || size.height < profile.minHeightPx) {
      errors.push(`Design is ${size.width}x${size.height}; minimum is ${profile.minWidthPx}x${profile.minHeightPx}.`);
    }
    if (profile.widthPx > 0 && profile.heightPx > 0) {
      const expectedRatio = profile.widthPx / profile.heightPx;
      const actualRatio = size.width / size.height;
      const ratioError = Math.abs(actualRatio - expectedRatio) / expectedRatio;
      if (ratioError > profile.ratioTolerance) {
        errors.push(`Aspect ratio ${actualRatio.toFixed(3)} does not match production ratio ${expectedRatio.toFixed(3)}.`);
      }
    }
    if (profile.widthPx > 0 && profile.heightPx > 0 && (size.width < profile.widthPx || size.height < profile.heightPx)) {
      warnings.push(`Master profile is ${profile.widthPx}x${profile.heightPx}; upscaling may be required.`);
    }
  }
  return { valid: errors.length === 0, filePath, ...size, errors, warnings, profile };
}

module.exports = { DEFAULT_PRODUCTION_PROFILE, readJpegSize, readPngSize, validateDesign };
