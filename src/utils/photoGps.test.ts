import { describe, expect, it } from 'vitest';
import { getPhotoLocation } from './photoMetadata';
function gpsFile(little: boolean, ns = 'N', ew = 'W', denominator = 1): File {
  const view = new DataView(new ArrayBuffer(136));
  const u16 = (p: number, v: number) => view.setUint16(p, v, little);
  const u32 = (p: number, v: number) => view.setUint32(p, v, little);
  u16(0, little ? 0x4949 : 0x4d4d); u16(2, 42); u32(4, 8);
  u16(8, 1); u16(10, 0x8825); u16(12, 4); u32(14, 1); u32(18, 26);
  u16(26, 4);
  for (const [i, tag, type, count, value] of [[0, 1, 2, 2, ns.charCodeAt(0)], [1, 2, 5, 3, 80], [2, 3, 2, 2, ew.charCodeAt(0)], [3, 4, 5, 3, 104]]) {
    const p = 28 + i * 12; u16(p, tag); u16(p + 2, type); u32(p + 4, count);
    if (type === 2) view.setUint8(p + 8, value); else u32(p + 8, value);
  }
  for (const [i, value] of [40, 30, 0, 3, 42, 0].entries()) { u32(80 + i * 8, value); u32(84 + i * 8, denominator); }
  return new File([view.buffer], 'test.tiff');
}
describe('GPS EXIF', () => {
  it('reads both byte orders and signed hemispheres', async () => {
    expect(await getPhotoLocation(gpsFile(true))).toEqual({ latitude: 40.5, longitude: -3.7 });
    expect(await getPhotoLocation(gpsFile(false, 'S', 'E'))).toEqual({ latitude: -40.5, longitude: 3.7 });
  });
  it('handles removed, corrupt or invalid metadata', async () => {
    expect(await getPhotoLocation(new File(['no metadata'], 'missing.jpg'))).toBeNull();
    expect(await getPhotoLocation(gpsFile(true, 'X', 'E'))).toBeNull();
    expect(await getPhotoLocation(gpsFile(true, 'N', 'E', 0))).toBeNull();
  });
  it('reads a JPEG APP1 segment', async () => {
    const tiff = new Uint8Array(await gpsFile(true).arrayBuffer());
    const exif = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, tiff.length + 8, 69, 120, 105, 102, 0, 0]);
    expect(await getPhotoLocation(new File([exif, tiff], 'test.jpg'))).toEqual({ latitude: 40.5, longitude: -3.7 });
  });
});
