import { test } from "node:test";
import assert from "node:assert/strict";
import { exifDateFromBuffer } from "../src/lib/photos.js";

/** JPEG mínimo con un bloque EXIF: IFD0 → ExifIFD → DateTimeOriginal. */
const jpegWithExif = (date, little = true) => {
  const tiff = [];
  const u16 = (n) => (little ? [n & 255, n >> 8] : [n >> 8, n & 255]);
  const u32 = (n) => (little ? [n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24] : [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255]);
  const text = [...date].map((c) => c.charCodeAt(0)).concat(0); // 20 bytes
  // cabecera (8) + IFD0 (2 + 12 + 4 = 18) → ExifIFD en 26 (2 + 12 + 4 = 18) → texto en 44
  tiff.push(...(little ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(8));
  tiff.push(...u16(1), ...u16(0x8769), ...u16(4), ...u32(1), ...u32(26), ...u32(0));
  tiff.push(...u16(1), ...u16(0x9003), ...u16(2), ...u32(text.length), ...u32(44), ...u32(0));
  tiff.push(...text);
  const app1 = [..."Exif"].map((c) => c.charCodeAt(0)).concat(0, 0, ...tiff);
  const size = app1.length + 2;
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, size >> 8, size & 255, ...app1, 0xff, 0xd9]).buffer;
};

test("lee la fecha en que se tomó la foto (little y big endian)", () => {
  assert.equal(exifDateFromBuffer(jpegWithExif("2024:05:17 18:03:22")), "2024-05-17");
  assert.equal(exifDateFromBuffer(jpegWithExif("2023:12:31 23:59:59", false)), "2023-12-31");
});

test("sin EXIF o con fecha vacía devuelve null", () => {
  assert.equal(exifDateFromBuffer(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer), null);
  assert.equal(exifDateFromBuffer(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer), null);
  assert.equal(exifDateFromBuffer(jpegWithExif("0000:00:00 00:00:00")), null);
});
