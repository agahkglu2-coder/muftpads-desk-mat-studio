const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  IMAGE_EXTENSIONS,
  MOCKUP_EXTENSIONS,
  buildJobMatrix,
  discoverFiles,
  resolveOutputPath,
  slugifyBaseName,
} = require('../src/shared/batch-utils.cjs');

const tempDirectories = [];

function makeTempDir() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mokcup-batch-'));
  tempDirectories.push(directory);
  return directory;
}

afterEach(() => {
  while (tempDirectories.length) {
    fs.rmSync(tempDirectories.pop(), { recursive: true, force: true });
  }
});

describe('batch-utils', () => {
  test('discoverFiles finds supported files recursively', () => {
    const root = makeTempDir();
    const nested = path.join(root, 'nested');
    fs.mkdirSync(nested);
    fs.writeFileSync(path.join(root, 'one.psd'), '');
    fs.writeFileSync(path.join(nested, 'two.psd'), '');
    fs.writeFileSync(path.join(nested, 'skip.txt'), '');

    const mockups = discoverFiles(root, MOCKUP_EXTENSIONS);

    expect(mockups).toEqual([path.join(root, 'one.psd'), path.join(nested, 'two.psd')].sort());
  });

  test('buildJobMatrix creates every design and mockup combination', () => {
    const jobs = buildJobMatrix(
      ['C:\\mockups\\shirt.psd', 'C:\\mockups\\mug.psd'],
      ['C:\\designs\\first.png', 'C:\\designs\\second.jpg'],
    );

    expect(jobs).toHaveLength(4);
    expect(jobs[0].designSlug).toBe('first');
    expect(jobs[0].mockupSlug).toBe('shirt');
  });

  test('resolveOutputPath increments suffixes when overwrite is disabled', () => {
    const root = makeTempDir();
    const existing = path.join(root, 'poster__device.png');
    fs.writeFileSync(existing, '');

    const outputPath = resolveOutputPath({
      designSlug: 'poster',
      mockupSlug: 'device',
      outputDir: root,
      extension: '.png',
      overwrite: false,
    });

    expect(outputPath).toBe(path.join(root, 'poster__device-2.png'));
  });

  test('slugifyBaseName normalizes punctuation and spacing', () => {
    expect(slugifyBaseName('C:\\designs\\Cool Poster 01!.png')).toBe('cool-poster-01');
  });

  test('image extension set accepts jpg and png', () => {
    expect(IMAGE_EXTENSIONS.has('.png')).toBe(true);
    expect(IMAGE_EXTENSIONS.has('.jpg')).toBe(true);
    expect(IMAGE_EXTENSIONS.has('.jpeg')).toBe(true);
  });
});
