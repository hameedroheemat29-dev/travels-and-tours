/**
 * Minimal JPEG metadata writers for exports.
 *
 * Guards against the most common lab/portal complaint about browser-exported
 * photos ("no DPI information") and stamps the photographer credits a few
 * passport authorities require on the reverse of a print.
 *
 * A JPEG is a chain of segments: `FF <marker> <len HI> <len LO> <payload…>`,
 * where `len` counts its own two bytes. All offsets below follow that rule.
 */

function dataUrlToBytes(dataUrl: string): { bytes: Uint8Array; prefix: string } | null {
  const comma = dataUrl.indexOf(",");
  if (comma < 0) return null;
  const meta = dataUrl.slice(0, comma);
  if (!meta.includes("jpeg") && !meta.includes("jpg")) return null;
  const bin = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  return { bytes, prefix: dataUrl.slice(0, comma) };
}

function bytesToDataUrl(bytes: Uint8Array, prefix: string): string {
  let s = "";
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) {
    s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + CH)) as unknown as number[]);
  }
  return `${prefix},${btoa(s)}`;
}

/** Byte offset just past the SOI marker (start of the first segment). */
const SOI_END = 2;

/** Total byte length of the segment starting at `at` (marker + payload). */
function segmentLength(bytes: Uint8Array, at: number): number {
  const len = (bytes[at + 2] << 8) | bytes[at + 3];
  return 2 + len; // marker (2) + payload (len)
}

/** Locate the APP0 (JFIF) segment if it is the first segment. */
function findApp0(bytes: Uint8Array): { at: number; total: number } | null {
  if (bytes[SOI_END] === 0xff && bytes[SOI_END + 1] === 0xe0) {
    // The generated JPEGs carry a 2-byte "JFXX" APP0, not a JFIF one. Their
    // segment length is still carried correctly in bytes 4-5, so the generic
    // parser is accurate — we simply replace it with a JFIF APP0 for the DPI.
    return { at: SOI_END, total: segmentLength(bytes, SOI_END) };
  }
  return null;
}

/**
 * Write a JFIF APP0 carrying the DPI. Replaces any existing APP0 rather than
 * appending a second one, and never disturbs the following segment.
 */
export function setJpegDpi(dataUrl: string, dpi = 300): string {
  const parsed = dataUrlToBytes(dataUrl);
  if (!parsed) return dataUrl;
  const { bytes, prefix } = parsed;

  const density = Math.max(1, Math.min(65535, Math.round(dpi)));
  const jfif = new Uint8Array([
    0xff, 0xe0, 0x00, 0x10, // APP0, payload length 16
    0x4a, 0x46, 0x49, 0x46, 0x00, // "JFIF\0"
    0x01, 0x01, // version 1.1
    0x01, // units: dots per inch
    (density >> 8) & 0xff, density & 0xff,
    (density >> 8) & 0xff, density & 0xff,
    0x00, 0x00, // no embedded thumbnail
  ]);

  const app0 = findApp0(bytes);
  const replaceEnd = app0 ? app0.at + app0.total : SOI_END;

  const out = new Uint8Array(bytes.length - (replaceEnd - SOI_END) + jfif.length);
  out.set(bytes.subarray(0, SOI_END), 0);
  out.set(jfif, SOI_END);
  out.set(bytes.subarray(replaceEnd), SOI_END + jfif.length);

  return bytesToDataUrl(out, prefix);
}

/**
 * Insert an APP1/EXIF block carrying Artist, ImageDescription and Software.
 * Per the JFIF spec the APP0 must stay first, so the APP1 is inserted
 * immediately after it (or right after SOI when there is no APP0).
 */
export function writeExif(
  dataUrl: string,
  fields: { artist: string; description: string; software?: string },
): string {
  const parsed = dataUrlToBytes(dataUrl);
  if (!parsed) return dataUrl;
  const { bytes, prefix } = parsed;

  const ascii = (s: string) => {
    const clean = s.replace(/[^\x20-\x7e]/g, " ").slice(0, 200);
    const arr = new Uint8Array(clean.length + 1); // NUL terminated
    for (let i = 0; i < clean.length; i++) arr[i] = clean.charCodeAt(i);
    return arr;
  };

  const entries = [
    { tag: 0x010e, data: ascii(fields.description) }, // ImageDescription
    { tag: 0x0131, data: ascii(fields.software ?? "Lumen Portrait Studio") }, // Software
    { tag: 0x013b, data: ascii(fields.artist) }, // Artist
  ];

  // TIFF header (little endian) + IFD0
  const ifdOffset = 8;
  const ifdSize = 2 + entries.length * 12 + 4;
  let dataOffset = ifdOffset + ifdSize;

  const ifd = new Uint8Array(ifdSize);
  const dv = new DataView(ifd.buffer);
  dv.setUint16(0, entries.length, true);
  let p = 2;
  const blobs: Uint8Array[] = [];
  for (const e of entries) {
    dv.setUint16(p, e.tag, true);
    dv.setUint16(p + 2, 2, true); // ASCII
    dv.setUint32(p + 4, e.data.length, true);
    if (e.data.length <= 4) {
      ifd.set(e.data, p + 8);
    } else {
      dv.setUint32(p + 8, dataOffset, true);
      blobs.push(e.data);
      dataOffset += e.data.length;
    }
    p += 12;
  }
  dv.setUint32(p, 0, true); // next IFD: none

  const tiff = new Uint8Array(8);
  tiff[0] = 0x49; tiff[1] = 0x49; tiff[2] = 0x2a; tiff[3] = 0x00; // "II*\0"
  tiff[4] = 0x08; // IFD0 at offset 8

  const tiffLen = tiff.length + ifd.length + blobs.reduce((a, b) => a + b.length, 0);
  const exifHeader = new Uint8Array([0x45, 0x78, 0x69, 0x66, 0x00, 0x00]); // "Exif\0\0"
  const payloadLen = exifHeader.length + tiffLen;
  const app1Len = payloadLen + 2; // length field includes itself
  if (app1Len > 0xffff) return dataUrl;

  const app1 = new Uint8Array(2 + app1Len);
  app1[0] = 0xff;
  app1[1] = 0xe1;
  app1[2] = (app1Len >> 8) & 0xff;
  app1[3] = app1Len & 0xff;
  let w = 4;
  app1.set(exifHeader, w); w += exifHeader.length;
  app1.set(tiff, w); w += tiff.length;
  app1.set(ifd, w); w += ifd.length;
  for (const b of blobs) {
    app1.set(b, w);
    w += b.length;
  }

  const app0 = findApp0(bytes);
  const insertAt = app0 ? app0.at + app0.total : SOI_END;

  const out = new Uint8Array(bytes.length + app1.length);
  out.set(bytes.subarray(0, insertAt), 0);
  out.set(app1, insertAt);
  out.set(bytes.subarray(insertAt), insertAt + app1.length);

  return bytesToDataUrl(out, prefix);
}
