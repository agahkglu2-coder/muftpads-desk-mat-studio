import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_ENCODED_IMAGE_BYTES,
  encodedBase64Bytes,
  isImagePayloadAllowed,
} from '../src/core/seo/image-policy.mjs';

test('rejects a 6MB encoded image payload before the Anthropic request', () => {
  const data = 'A'.repeat(6 * 1024 * 1024);
  assert.equal(encodedBase64Bytes(data), 6 * 1024 * 1024);
  assert.equal(isImagePayloadAllowed({ data, mediaType: 'image/jpeg' }), false);
});

test('accepts an encoded image below the 4MB safety target', () => {
  const data = 'A'.repeat(MAX_ENCODED_IMAGE_BYTES - 1);
  assert.equal(isImagePayloadAllowed({ data, mediaType: 'image/webp' }), true);
});
