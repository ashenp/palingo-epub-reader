import { BookError } from './types';

/** Font obfuscation algorithms. These are not DRM; the engine decodes them. */
const FONT_OBFUSCATION = new Set(['http://www.idpf.org/2008/embedding', 'http://ns.adobe.com/pdf/enc#RC']);

/** True when the first bytes are a ZIP local file header. */
export function hasZipSignature(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

/**
 * Decide from `META-INF/encryption.xml` and the presence of a rights file
 * whether the book is DRM-protected. Font obfuscation is not DRM.
 */
export function detectDrm(encryptionXml: string | null, hasRightsFile: boolean): boolean {
  if (hasRightsFile) return true;
  if (!encryptionXml) return false;
  const algorithms = [...encryptionXml.matchAll(/EncryptionMethod[^>]*Algorithm\s*=\s*["']([^"']+)["']/g)].map(
    (match) => match[1] ?? '',
  );
  return algorithms.some((algorithm) => !FONT_OBFUSCATION.has(algorithm));
}

/** Throw `BookError('not-epub')` unless the blob starts with a ZIP signature. */
export async function assertZip(file: Blob): Promise<void> {
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (!hasZipSignature(head)) throw new BookError('not-epub');
}
