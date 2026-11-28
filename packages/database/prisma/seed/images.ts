// Photos FICTIVES du seed : images PNG générées (aplat et motif), sans aucun contenu réel.
// Chaque image est unique (motif dépendant de l'index) pour que les empreintes diffèrent.
import { deflateSync } from 'node:zlib';

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf: Buffer) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** Image 160 × 120 : fond gris clair, bandeau diagonal dont la position dépend de l'index. */
export function fictivePhoto(index: number): Buffer {
  const w = 160;
  const h = 120;
  const raw = Buffer.alloc(h * (w * 3 + 1));
  const offset = (index * 37) % w;
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const band = Math.abs(((x + y + offset) % w) - w / 2) < 6;
      const frame = x < 3 || y < 3 || x >= w - 3 || y >= h - 3;
      const [r, g, b] = frame ? [0x10, 0x2b, 0x70] : band ? [0xf2, 0xd5, 0x00] : [0xd5, 0xda, 0xe3];
      const o = y * (w * 3 + 1) + 1 + x * 3;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
