/*
 * When a photo was taken: the EXIF date in a JPEG file, as written by the
 * camera. Without a time zone in the file the one of the device is used.
 */

const TAKEN = 0x9003; // DateTimeOriginal
const ZONE = 0x9011; // OffsetTimeOriginal
const DETAILS = 0x8769; // where the block with these two starts

// buffer: start of the file (ArrayBuffer). Returns a Date or null
export function photoTime(buffer) {
  try {
    const exif = findExif(new DataView(buffer));
    const main = exif && readTags(exif, exif.getUint32(4, little(exif)));
    const tags = main?.[DETAILS] ? readTags(exif, main[DETAILS]) : {};
    const at = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/.exec(tags[TAKEN] || "");
    if (!at) return null;
    const zone = /^[+-]\d\d:\d\d/.exec(tags[ZONE] || "")?.[0] || "";
    const date = new Date(`${at[1]}-${at[2]}-${at[3]}T${at[4]}:${at[5]}:${at[6]}${zone}`);
    return Number.isNaN(date.getTime()) ? null : date;
  } catch {
    // Cut off or damaged: no time
    return null;
  }
}

const little = (exif) => exif.getUint16(0) === 0x4949;

// The TIFF block inside the APP1 segment
function findExif(view) {
  if (view.getUint16(0) !== 0xffd8) return null;
  let at = 2;
  while (at + 4 < view.byteLength) {
    const marker = view.getUint16(at);
    const length = view.getUint16(at + 2);
    if (marker === 0xffe1 && view.getUint32(at + 4) === 0x45786966) return new DataView(view.buffer, at + 10, Math.min(length - 8, view.byteLength - at - 10));
    // The picture itself starts, no more headers
    if (marker === 0xffda || marker >> 8 !== 0xff) return null;
    at += 2 + length;
  }
  return null;
}

// Texts (type 2) and 32 bit numbers (type 4) of one directory
function readTags(exif, start) {
  const le = little(exif);
  const tags = {};
  const count = exif.getUint16(start, le);
  for (let i = 0; i < count; i++) {
    const at = start + 2 + i * 12;
    const tag = exif.getUint16(at, le);
    const type = exif.getUint16(at + 2, le);
    const size = exif.getUint32(at + 4, le);
    if (type === 4) tags[tag] = exif.getUint32(at + 8, le);
    if (type !== 2 || size > 100) continue;
    const from = size > 4 ? exif.getUint32(at + 8, le) : at + 8;
    let text = "";
    for (let k = 0; k < size; k++) text += String.fromCharCode(exif.getUint8(from + k));
    tags[tag] = text;
  }
  return tags;
}
