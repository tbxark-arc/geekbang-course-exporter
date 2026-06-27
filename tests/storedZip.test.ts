import { describe, expect, it } from 'vitest';
import { crc32Bytes, StoredZipBuilder } from '../src/storedZip';

describe('stored zip writer', () => {
  it('calculates crc32 for known content', () => {
    expect(crc32Bytes(new TextEncoder().encode('hello'))).toBe(0x3610a686);
  });

  it('creates a valid store-only zip shape', async () => {
    const zip = new StoredZipBuilder();
    await zip.addText('course/001-title.md', '# title\n');
    await zip.addBlob('course/assets/a.txt', new Blob(['asset']));

    const bytes = new Uint8Array(await zip.build().arrayBuffer());
    const view = new DataView(bytes.buffer);
    expect(view.getUint32(0, true)).toBe(0x04034b50);

    const endOffset = findSignature(bytes, 0x06054b50);
    expect(endOffset).toBeGreaterThan(0);
    expect(new DataView(bytes.buffer).getUint16(endOffset + 8, true)).toBe(2);
  });
});

function findSignature(bytes: Uint8Array, signature: number): number {
  for (let index = bytes.byteLength - 4; index >= 0; index -= 1) {
    const view = new DataView(bytes.buffer, index, 4);
    if (view.getUint32(0, true) === signature) {
      return index;
    }
  }

  return -1;
}
