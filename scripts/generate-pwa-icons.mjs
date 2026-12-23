import fs from "node:fs";
import zlib from "node:zlib";

fs.mkdirSync("public", { recursive: true });

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) {
    c = (c >>> 8) ^ CRC_TABLE[(c ^ buf[i]) & 0xff];
  }
  return (c ^ -1) >>> 0;
}
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[i] = c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const name = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])), 0);
  return Buffer.concat([len, name, data, crc]);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function makeIcon(size) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  const bg = [25, 26, 30, 255];      // #191A1E obsidian rail
  const accent = [232, 89, 12, 255]; // #E8590C EMIGuard ember
  const white = [255, 255, 255, 255];
  const r = size * 0.22;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      // Rounded square mask
      const nx = x + 0.5;
      const ny = y + 0.5;
      const cx = Math.max(r, Math.min(size - r, nx));
      const cy = Math.max(r, Math.min(size - r, ny));
      const insideBg = Math.hypot(nx - cx, ny - cy) <= r;

      let col = insideBg ? bg : [0, 0, 0, 0];

      // Shield shape (normalized to 24x24 grid)
      const u = (nx / size) * 24;
      const v = (ny / size) * 24;
      if (u >= 5 && u <= 19 && v >= 3.5 && v <= 20.5) {
        const dx = Math.abs(u - 12);
        const topEdge = 3.5 + dx * 0.28;
        const bottomLimit = v <= 12 ? 20.5 : 20.5 - Math.pow(dx / 7, 1.45) * 8.5;
        if (v >= topEdge && v <= bottomLimit) {
          col = accent;
        }
      }

      // Crisp white checkmark inside shield
      const d1 = distToSegment(u, v, 8.6, 12.2, 11.2, 14.8);
      const d2 = distToSegment(u, v, 11.2, 14.8, 15.8, 9.6);
      if (Math.min(d1, d2) <= 1.05) {
        col = white;
      }

      raw[idx] = col[0];
      raw[idx + 1] = col[1];
      raw[idx + 2] = col[2];
      raw[idx + 3] = col[3];
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

fs.writeFileSync("public/icon-192.png", makeIcon(192));
fs.writeFileSync("public/icon-512.png", makeIcon(512));
console.log("Generated public/icon-192.png and public/icon-512.png");
