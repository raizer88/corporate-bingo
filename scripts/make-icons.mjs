// Genera i placeholder PNG delle icone PWA senza dipendenze: un quadrato scuro
// con una griglia 5×5 e la diagonale lime. Va sostituito con l'icona vera
// (public/assets/ASSETS.md) ma è un PNG valido, quindi il manifest non si rompe.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const publicDir = resolve(here, '..', 'public');

const SIZE = 512;
const pixels = new Uint8ClampedArray(SIZE * SIZE * 4);

const gridInset = SIZE * 0.19;
const gridSize = SIZE - gridInset * 2;
const gap = SIZE * 0.024;
const cell = (gridSize - gap * 4) / 5;
const radius = cell * 0.28;

const diagonal = new Set(['0,0', '1,1', '2,2', '3,3', '4,4']);

function inRoundRect(x, y, left, top, width, height, r) {
  if (x < left || x >= left + width || y < top || y >= top + height) {
    return false;
  }
  const cx = Math.min(Math.max(x, left + r), left + width - r);
  const cy = Math.min(Math.max(y, top + r), top + height - r);
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= r * r;
}

const centers = [];
for (let row = 0; row < 5; row += 1) {
  for (let column = 0; column < 5; column += 1) {
    const left = gridInset + column * (cell + gap);
    const top = gridInset + row * (cell + gap);
    if (diagonal.has(`${row},${column}`)) {
      centers.push({ x: left + cell / 2, y: top + cell / 2 });
    }
  }
}

for (let y = 0; y < SIZE; y += 1) {
  for (let x = 0; x < SIZE; x += 1) {
    const t = (x + y) / (SIZE * 2);
    let r = Math.round(7 + t * 9);
    let g = Math.round(7 + t * 12);
    let b = Math.round(14 + t * 17);

    // Alone lime attorno alla diagonale.
    let glow = 0;
    for (const center of centers) {
      const dx = x - center.x;
      const dy = y - center.y;
      glow += Math.exp(-(dx * dx + dy * dy) / (2 * (SIZE * 0.14) ** 2));
    }
    if (glow > 0.02) {
      const amount = Math.min(glow * 0.32, 0.75);
      r = Math.round(r + (198 - r) * amount);
      g = Math.round(g + (255 - g) * amount);
      b = Math.round(b + (61 - b) * amount);
    }

    let drawn = false;
    for (let row = 0; row < 5 && !drawn; row += 1) {
      for (let column = 0; column < 5 && !drawn; column += 1) {
        const left = gridInset + column * (cell + gap);
        const top = gridInset + row * (cell + gap);
        if (!inRoundRect(x, y, left, top, cell, cell, radius)) {
          continue;
        }
        drawn = true;
        if (diagonal.has(`${row},${column}`)) {
          const vertical = (y - top) / cell;
          r = Math.round(198 - vertical * 60);
          g = Math.round(255 - vertical * 20);
          b = Math.round(61 + vertical * 140);
        } else {
          // Cella vuota: vetro bianco al 10% sopra il fondo.
          r = Math.round(r * 0.9 + 255 * 0.1);
          g = Math.round(g * 0.9 + 255 * 0.1);
          b = Math.round(b * 0.9 + 255 * 0.1);
        }
      }
    }

    const index = (y * SIZE + x) * 4;
    pixels[index] = r;
    pixels[index + 1] = g;
    pixels[index + 2] = b;
    pixels[index + 3] = 255;
  }
}

// Bordo luminoso del quadrato (rim light ciano/magenta).
const rim = SIZE * 0.035;
for (let y = 0; y < SIZE; y += 1) {
  for (let x = 0; x < SIZE; x += 1) {
    const distanceToEdge = Math.min(x, y, SIZE - 1 - x, SIZE - 1 - y);
    if (distanceToEdge > rim || !inRoundRect(x, y, 0, 0, SIZE, SIZE, SIZE * 0.22)) {
      continue;
    }
    const strength = 1 - distanceToEdge / rim;
    const index = (y * SIZE + x) * 4;
    const mix = strength * 0.35;
    const tint = x / SIZE;
    pixels[index] = Math.round(pixels[index] + (56 + (255 - 56) * tint - pixels[index]) * mix);
    pixels[index + 1] = Math.round(pixels[index + 1] + (232 - pixels[index + 1]) * mix * (1 - tint));
    pixels[index + 2] = Math.round(pixels[index + 2] + (255 - pixels[index + 2]) * mix);
  }
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, rowStart + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function downscale(source, sourceSize, targetSize) {
  const output = new Uint8ClampedArray(targetSize * targetSize * 4);
  const factor = sourceSize / targetSize;
  for (let y = 0; y < targetSize; y += 1) {
    for (let x = 0; x < targetSize; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let count = 0;
      const startX = Math.floor(x * factor);
      const startY = Math.floor(y * factor);
      const endX = Math.min(sourceSize, Math.floor((x + 1) * factor));
      const endY = Math.min(sourceSize, Math.floor((y + 1) * factor));
      for (let sy = startY; sy < endY; sy += 1) {
        for (let sx = startX; sx < endX; sx += 1) {
          const index = (sy * sourceSize + sx) * 4;
          r += source[index];
          g += source[index + 1];
          b += source[index + 2];
          a += source[index + 3];
          count += 1;
        }
      }
      const target = (y * targetSize + x) * 4;
      const divisor = Math.max(count, 1);
      output[target] = r / divisor;
      output[target + 1] = g / divisor;
      output[target + 2] = b / divisor;
      output[target + 3] = a / divisor;
    }
  }
  return output;
}

mkdirSync(publicDir, { recursive: true });

const icon512 = encodePng(SIZE, SIZE, pixels);
writeFileSync(resolve(publicDir, 'icon-512.png'), icon512);
writeFileSync(resolve(publicDir, 'icon-192.png'), encodePng(192, 192, downscale(pixels, SIZE, 192)));
writeFileSync(resolve(publicDir, 'apple-touch-icon.png'), encodePng(180, 180, downscale(pixels, SIZE, 180)));

console.log(`icon-512.png ${icon512.length} byte`);
console.log('icon-192.png e apple-touch-icon.png generati');
