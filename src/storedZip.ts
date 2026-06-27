export interface BlobWriteProgress {
  loaded: number;
  total: number;
}

interface ZipEntry {
  fileNameBytes: Uint8Array;
  crc32: number;
  size: number;
  localHeaderOffset: number;
  dosTime: number;
  dosDate: number;
}

const ZIP_LOCAL_FILE_HEADER = 0x04034b50;
const ZIP_CENTRAL_DIRECTORY_HEADER = 0x02014b50;
const ZIP_END_OF_CENTRAL_DIRECTORY = 0x06054b50;
const ZIP_VERSION_NEEDED = 20;
const ZIP_UTF8_FLAG = 0x0800;
const ZIP_STORE_METHOD = 0;
const ZIP_UINT32_MAX = 0xffffffff;
const encoder = new TextEncoder();
const crc32Table = createCrc32Table();

export class StoredZipBuilder {
  private readonly entries: ZipEntry[] = [];
  private readonly parts: BlobPart[] = [];
  private byteLength = 0;

  async addText(fileName: string, content: string, modifiedAt = new Date()): Promise<void> {
    const data = encoder.encode(content);
    this.addPreparedFile(fileName, bytesToArrayBuffer(data), data.byteLength, crc32Bytes(data), modifiedAt);
    await yieldToBrowser();
  }

  async addBlob(
    fileName: string,
    blob: Blob,
    onProgress?: (progress: BlobWriteProgress) => void,
    modifiedAt = new Date()
  ): Promise<void> {
    const crc32 = await crc32Blob(blob, onProgress);
    this.addPreparedFile(fileName, blob, blob.size, crc32, modifiedAt);
    await yieldToBrowser();
  }

  build(): Blob {
    const centralDirectoryOffset = this.byteLength;
    const centralDirectoryParts: BlobPart[] = [];
    let centralDirectorySize = 0;

    for (const entry of this.entries) {
      const header = createCentralDirectoryHeader(entry);
      centralDirectoryParts.push(bytesToArrayBuffer(header), bytesToArrayBuffer(entry.fileNameBytes));
      centralDirectorySize += header.byteLength + entry.fileNameBytes.byteLength;
    }

    ensureUint16(this.entries.length, 'ZIP 文件数量过多');
    ensureUint32(centralDirectoryOffset, 'ZIP 目录偏移超过 4GB，暂不支持 ZIP64');
    ensureUint32(centralDirectorySize, 'ZIP 目录超过 4GB，暂不支持 ZIP64');

    const endRecord = createEndOfCentralDirectoryRecord({
      entryCount: this.entries.length,
      centralDirectorySize,
      centralDirectoryOffset
    });

    return new Blob([...this.parts, ...centralDirectoryParts, bytesToArrayBuffer(endRecord)], {
      type: 'application/zip'
    });
  }

  private addPreparedFile(fileName: string, content: BlobPart, size: number, crc32: number, modifiedAt: Date): void {
    const normalizedName = normalizeZipPath(fileName);
    const fileNameBytes = encoder.encode(normalizedName);
    ensureUint16(fileNameBytes.byteLength, `文件名过长：${normalizedName}`);
    ensureUint32(size, `文件超过 4GB，暂不支持 ZIP64：${normalizedName}`);
    ensureUint32(this.byteLength, 'ZIP 偏移超过 4GB，暂不支持 ZIP64');

    const { dosTime, dosDate } = toDosDateTime(modifiedAt);
    const entry: ZipEntry = {
      fileNameBytes,
      crc32,
      size,
      localHeaderOffset: this.byteLength,
      dosTime,
      dosDate
    };
    const header = createLocalFileHeader(entry);

    this.parts.push(bytesToArrayBuffer(header), bytesToArrayBuffer(fileNameBytes), content);
    this.byteLength += header.byteLength + fileNameBytes.byteLength + size;
    ensureUint32(this.byteLength, 'ZIP 内容超过 4GB，暂不支持 ZIP64');
    this.entries.push(entry);
  }
}

export function crc32Bytes(bytes: Uint8Array, initial = 0xffffffff): number {
  let crc = initial;

  for (const byte of bytes) {
    crc = (crc >>> 8) ^ crc32Table[(crc ^ byte) & 0xff];
  }

  return (crc ^ 0xffffffff) >>> 0;
}

async function crc32Blob(blob: Blob, onProgress?: (progress: BlobWriteProgress) => void): Promise<number> {
  let loaded = 0;
  let crc = 0xffffffff;

  if (typeof blob.stream === 'function') {
    const reader = blob.stream().getReader();
    try {
      while (true) {
        const result = await reader.read();
        if (result.done) {
          break;
        }

        const chunk = result.value;
        crc = updateCrc32(chunk, crc);
        loaded += chunk.byteLength;
        onProgress?.({ loaded, total: blob.size });
        await yieldToBrowser();
      }
    } finally {
      reader.releaseLock();
    }

    return (crc ^ 0xffffffff) >>> 0;
  }

  const data = new Uint8Array(await blob.arrayBuffer());
  onProgress?.({ loaded: data.byteLength, total: blob.size });
  return crc32Bytes(data);
}

function updateCrc32(bytes: Uint8Array, crc: number): number {
  let next = crc;

  for (const byte of bytes) {
    next = (next >>> 8) ^ crc32Table[(next ^ byte) & 0xff];
  }

  return next;
}

function createLocalFileHeader(entry: ZipEntry): Uint8Array {
  const header = new Uint8Array(30);
  const view = new DataView(header.buffer);
  view.setUint32(0, ZIP_LOCAL_FILE_HEADER, true);
  view.setUint16(4, ZIP_VERSION_NEEDED, true);
  view.setUint16(6, ZIP_UTF8_FLAG, true);
  view.setUint16(8, ZIP_STORE_METHOD, true);
  view.setUint16(10, entry.dosTime, true);
  view.setUint16(12, entry.dosDate, true);
  view.setUint32(14, entry.crc32, true);
  view.setUint32(18, entry.size, true);
  view.setUint32(22, entry.size, true);
  view.setUint16(26, entry.fileNameBytes.byteLength, true);
  view.setUint16(28, 0, true);
  return header;
}

function createCentralDirectoryHeader(entry: ZipEntry): Uint8Array {
  const header = new Uint8Array(46);
  const view = new DataView(header.buffer);
  view.setUint32(0, ZIP_CENTRAL_DIRECTORY_HEADER, true);
  view.setUint16(4, ZIP_VERSION_NEEDED, true);
  view.setUint16(6, ZIP_VERSION_NEEDED, true);
  view.setUint16(8, ZIP_UTF8_FLAG, true);
  view.setUint16(10, ZIP_STORE_METHOD, true);
  view.setUint16(12, entry.dosTime, true);
  view.setUint16(14, entry.dosDate, true);
  view.setUint32(16, entry.crc32, true);
  view.setUint32(20, entry.size, true);
  view.setUint32(24, entry.size, true);
  view.setUint16(28, entry.fileNameBytes.byteLength, true);
  view.setUint16(30, 0, true);
  view.setUint16(32, 0, true);
  view.setUint16(34, 0, true);
  view.setUint16(36, 0, true);
  view.setUint32(38, 0, true);
  view.setUint32(42, entry.localHeaderOffset, true);
  return header;
}

function createEndOfCentralDirectoryRecord(options: {
  entryCount: number;
  centralDirectorySize: number;
  centralDirectoryOffset: number;
}): Uint8Array {
  const record = new Uint8Array(22);
  const view = new DataView(record.buffer);
  view.setUint32(0, ZIP_END_OF_CENTRAL_DIRECTORY, true);
  view.setUint16(4, 0, true);
  view.setUint16(6, 0, true);
  view.setUint16(8, options.entryCount, true);
  view.setUint16(10, options.entryCount, true);
  view.setUint32(12, options.centralDirectorySize, true);
  view.setUint32(16, options.centralDirectoryOffset, true);
  view.setUint16(20, 0, true);
  return record;
}

function createCrc32Table(): Uint32Array {
  const table = new Uint32Array(256);

  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }

  return table;
}

function normalizeZipPath(fileName: string): string {
  const normalized = fileName.replace(/\\/g, '/').replace(/^\/+/, '').trim();
  if (!normalized) {
    throw new Error('ZIP 文件名不能为空');
  }

  return normalized;
}

function toDosDateTime(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.min(2107, Math.max(1980, date.getFullYear()));
  const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  return { dosTime, dosDate };
}

function ensureUint16(value: number, message: string): void {
  if (value < 0 || value > 0xffff) {
    throw new Error(message);
  }
}

function ensureUint32(value: number, message: string): void {
  if (value < 0 || value > ZIP_UINT32_MAX) {
    throw new Error(message);
  }
}

function bytesToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}
