// Génère les icônes PWA PROVISOIRES de l'application mobile : aplat bleu institutionnel et
// bande jaune, sans aucun dessin de logo (§2.7 : pas de faux logo officiel).
// À remplacer par des icônes dérivées du logo fourni par CECAW.
// Usage : node infrastructure/scripts/generate-pwa-icons.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const BLUE = [0x10, 0x2b, 0x70];
const YELLOW = [0xf2, 0xd5, 0x00];

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};

function png(size, { maskable }) {
  const raw = Buffer.alloc(size * (size * 3 + 1));
  // Zone sûre des icônes « maskable » : 80 % centraux.
  const margin = maskable ? Math.round(size * 0.1) : 0;
  const bandTop = Math.round(size * 0.62);
  const bandBottom = Math.round(size * 0.7);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0; // filtre « None »
    for (let x = 0; x < size; x++) {
      const inBand =
        y >= bandTop &&
        y < bandBottom &&
        x >= margin + size * 0.18 &&
        x < size - margin - size * 0.18;
      const [r, g, b] = inBand ? YELLOW : BLUE;
      const o = y * (size * 3 + 1) + 1 + x * 3;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // profondeur
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out = resolve(dirname(fileURLToPath(import.meta.url)), '../../apps/mobile/public/icons');
mkdirSync(out, { recursive: true });
for (const [name, size, maskable] of [
  ['icon-192.png', 192, false],
  ['icon-512.png', 512, false],
  ['icon-maskable-512.png', 512, true],
  ['apple-touch-icon.png', 180, false],
]) {
  writeFileSync(resolve(out, name), png(size, { maskable }));
  console.log(`✔ ${name}`);
}
