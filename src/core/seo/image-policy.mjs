export const MAX_ENCODED_IMAGE_BYTES = 4 * 1024 * 1024;

export function encodedBase64Bytes(value) {
  return new TextEncoder().encode(String(value || '')).byteLength;
}

export function isImagePayloadAllowed(image) {
  return Boolean(
    image?.data
    && /^image\/(jpeg|png|webp)$/.test(image.mediaType || '')
    && encodedBase64Bytes(image.data) <= MAX_ENCODED_IMAGE_BYTES
  );
}
