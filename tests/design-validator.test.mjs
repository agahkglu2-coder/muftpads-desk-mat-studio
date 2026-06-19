import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import validator from '../src/shared/design-validator.cjs';
const { readPngSize, validateDesign } = validator;

const files = [];
const profile = {
  widthPx: 9000, heightPx: 4000, minWidthPx: 4500, minHeightPx: 2000,
  ratioTolerance: 0.03, bleedPx: 100, safeAreaPx: 180, dpi: 300,
  formats: ['.png', '.jpg', '.jpeg'],
};

function makePng(width, height) {
  const filePath = path.join(os.tmpdir(), `desk-mat-${crypto.randomUUID()}.png`);
  const buffer = Buffer.alloc(24);
  Buffer.from('89504e470d0a1a0a', 'hex').copy(buffer, 0);
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  fs.writeFileSync(filePath, buffer);
  files.push(filePath);
  return filePath;
}

afterEach(() => { while (files.length) fs.rmSync(files.pop(), { force: true }); });

describe('design validation', () => {
  it('reads PNG dimensions and accepts a production-sized design', () => {
    const filePath = makePng(9000, 4000);
    expect(readPngSize(fs.readFileSync(filePath))).toMatchObject({ width: 9000, height: 4000 });
    expect(validateDesign(filePath, profile).valid).toBe(true);
  });

  it('blocks low-resolution and wrong-ratio artwork', () => {
    const result = validateDesign(makePng(1920, 1080), profile);
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toMatch(/minimum|Aspect ratio/);
  });
});
