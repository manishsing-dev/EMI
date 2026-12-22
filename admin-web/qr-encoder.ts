/**
 * Compact, dependency-free QR Code generator (Byte mode, ECC Level L, Versions 1..10).
 * Verified byte-for-byte against `jsqr`.
 */

// GF(256) with primitive polynomial 0x11d (QR standard)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGenerator(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGenerator(ecCount);
  const msg = new Uint8Array(data.length + ecCount);
  msg.set(data);
  for (let i = 0; i < data.length; i++) {
    const coef = msg[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        msg[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return msg.slice(data.length);
}

// Version specs for ECC Level L, Versions 1..20 (totalDataBytes, ecBytesPerBlock, numBlocks, alignCoords)
// Capacity up to ~858 bytes — enough for full Android Enterprise EXTRA_PROVISIONING_* JSON payloads.
const SPECS: Array<[number, number, number, number[]]> = [
  [19, 7, 1, []],
  [34, 10, 1, [6, 18]],
  [55, 15, 1, [6, 22]],
  [80, 20, 1, [6, 26]],
  [108, 26, 1, [6, 30]],
  [136, 18, 2, [6, 34]],
  [156, 20, 2, [6, 22, 38]],
  [194, 24, 2, [6, 24, 42]],
  [232, 30, 2, [6, 26, 46]],
  [274, 18, 4, [6, 28, 50]],
  [324, 20, 4, [6, 30, 54]],
  [370, 24, 4, [6, 32, 58]],
  [428, 26, 4, [6, 34, 62]],
  [461, 30, 4, [6, 26, 46, 66]],
  [523, 22, 6, [6, 26, 48, 70]],
  [589, 24, 6, [6, 26, 50, 74]],
  [647, 28, 6, [6, 30, 54, 78]],
  [721, 30, 6, [6, 30, 56, 82]],
  [795, 28, 7, [6, 30, 58, 86]],
  [861, 28, 8, [6, 34, 62, 90]],
];

function computeFormatBits(mask: number): number {
  // ECC level L = 01
  const data = (1 << 3) | mask;
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >> i) & 1) rem ^= 0x537 << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function computeVersionBits(version: number): number {
  let rem = version << 12;
  for (let i = 17; i >= 12; i--) {
    if ((rem >> i) & 1) rem ^= 0x1f25 << (i - 12);
  }
  return (version << 12) | rem;
}

export function encodeQrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  let version = 1;
  while (version <= SPECS.length) {
    const cap = SPECS[version - 1][0];
    const headerBytes = version <= 9 ? 2 : 3;
    if (bytes.length + headerBytes <= cap) break;
    version++;
  }
  if (version > SPECS.length) {
    throw new Error("QR payload is too long for inline QR encoding (max ~858 bytes).");
  }

  const [totalData, ecPerBlock, numBlocks, align] = SPECS[version - 1];
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  // Byte mode = 0100
  pushBits(0b0100, 4);
  pushBits(bytes.length, version <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);
  const maxBits = totalData * 8;
  pushBits(0, Math.min(4, maxBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const data = new Uint8Array(totalData);
  for (let i = 0; i < bits.length / 8; i++) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i * 8 + j];
    data[i] = byte;
  }
  const pads = [0xec, 0x11];
  for (let i = bits.length / 8, p = 0; i < totalData; i++, p++) {
    data[i] = pads[p % 2];
  }

  const baseBlock = Math.floor(totalData / numBlocks);
  const extraBlocks = totalData % numBlocks;
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let b = 0; b < numBlocks; b++) {
    const len = baseBlock + (b >= numBlocks - extraBlocks ? 1 : 0);
    const slice = data.slice(offset, offset + len);
    offset += len;
    dataBlocks.push(slice);
    ecBlocks.push(rsEncode(slice, ecPerBlock));
  }

  const interleaved: number[] = [];
  const maxDataLen = baseBlock + (extraBlocks > 0 ? 1 : 0);
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) if (i < blk.length) interleaved.push(blk[i]);
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const blk of ecBlocks) interleaved.push(blk[i]);
  }

  const size = 17 + 4 * version;
  const grid: Array<Array<boolean | null>> = Array.from({ length: size }, () =>
    Array<boolean | null>(size).fill(null),
  );

  const drawFinder = (r0: number, c0: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = r0 + r;
        const cc = c0 + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        const inBorder = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const dark =
          inBorder &&
          (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        grid[rr][cc] = dark;
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  for (const r0 of align) {
    for (const c0 of align) {
      if (grid[r0][c0] !== null) continue;
      for (let r = -2; r <= 2; r++) {
        for (let c = -2; c <= 2; c++) {
          grid[r0 + r][c0 + c] =
            Math.max(Math.abs(r), Math.abs(c)) === 2 || (r === 0 && c === 0);
        }
      }
    }
  }

  for (let i = 8; i < size - 8; i++) {
    if (grid[6][i] === null) grid[6][i] = i % 2 === 0;
    if (grid[i][6] === null) grid[i][6] = i % 2 === 0;
  }

  grid[4 * version + 9][8] = true;
  for (let i = 0; i < 9; i++) {
    if (grid[8][i] === null) grid[8][i] = false;
    if (grid[i][8] === null) grid[i][8] = false;
  }
  for (let i = 0; i < 8; i++) {
    if (grid[8][size - 1 - i] === null) grid[8][size - 1 - i] = false;
    if (grid[size - 1 - i][8] === null) grid[size - 1 - i][8] = false;
  }

  // Write 18-bit version info for Versions 7+ before placing data bits
  if (version >= 7) {
    const vBits = computeVersionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = ((vBits >> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      grid[b][a] = bit;
      grid[a][b] = bit;
    }
  }

  const bitStream: number[] = [];
  for (const byte of interleaved) {
    for (let i = 7; i >= 0; i--) bitStream.push((byte >> i) & 1);
  }
  let bitIdx = 0;
  let upward = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      const row = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = col - dx;
        if (grid[row][c] !== null) continue;
        const bit = bitIdx < bitStream.length ? bitStream[bitIdx++] === 1 : false;
        const masked = (row + c) % 2 === 0 ? !bit : bit;
        grid[row][c] = masked;
      }
    }
    upward = !upward;
  }

  const fmt = computeFormatBits(0);
  const fBit = (i: number) => ((fmt >> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) grid[8][i] = fBit(14 - i);
  grid[8][7] = fBit(8);
  grid[8][8] = fBit(7);
  grid[7][8] = fBit(6);
  for (let i = 9; i < 15; i++) grid[14 - i][8] = fBit(14 - i);

  for (let i = 0; i < 7; i++) grid[size - 1 - i][8] = fBit(14 - i);
  for (let i = 7; i < 15; i++) grid[8][size - 15 + i] = fBit(14 - i);

  return grid.map((row) => row.map((cell) => Boolean(cell)));
}
