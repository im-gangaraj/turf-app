/* Pure JavaScript QR Code Generator (Versions 1-6, ECC Level M, Byte Mode) */
(function (global) {
  'use strict';

  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, ecLen) {
    const gen = rsGeneratorPoly(ecLen);
    const res = new Uint8Array(data.length + ecLen);
    res.set(data);
    for (let i = 0; i < data.length; i++) {
      const coef = res[i];
      if (coef !== 0) {
        for (let j = 0; j < gen.length; j++) {
          res[i + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return res.slice(data.length);
  }

  // Version table for ECC Level M: [totalCodewords, dataCodewords, ecPerBlock, blocks]
  const VERSIONS = {
    1: { size: 21, total: 26, data: 16, ecPerBlock: 10, g1Blocks: 1, g1Data: 16, g2Blocks: 0, g2Data: 0, align: [] },
    2: { size: 25, total: 44, data: 28, ecPerBlock: 16, g1Blocks: 1, g1Data: 28, g2Blocks: 0, g2Data: 0, align: [6, 18] },
    3: { size: 29, total: 70, data: 44, ecPerBlock: 26, g1Blocks: 1, g1Data: 44, g2Blocks: 0, g2Data: 0, align: [6, 22] },
    4: { size: 33, total: 100, data: 64, ecPerBlock: 18, g1Blocks: 2, g1Data: 32, g2Blocks: 0, g2Data: 0, align: [6, 26] },
    5: { size: 37, total: 134, data: 86, ecPerBlock: 24, g1Blocks: 2, g1Data: 43, g2Blocks: 0, g2Data: 0, align: [6, 30] },
    6: { size: 41, total: 172, data: 108, ecPerBlock: 16, g1Blocks: 4, g1Data: 27, g2Blocks: 0, g2Data: 0, align: [6, 34] }
  };

  function encodeBytes(text) {
    const bytes = new TextEncoder().encode(text);
    let ver = 1;
    while (ver <= 6 && bytes.length + 2 > VERSIONS[ver].data) ver++;
    if (ver > 6) {
      throw new Error('QR payload too long');
    }
    const spec = VERSIONS[ver];
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
    };

    // Byte mode indicator (0100) + 8-bit length (valid for versions 1-9)
    pushBits(0b0100, 4);
    pushBits(bytes.length, 8);
    for (const b of bytes) pushBits(b, 8);

    const maxBits = spec.data * 8;
    const termLen = Math.min(4, maxBits - bits.length);
    pushBits(0, termLen);
    while (bits.length % 8 !== 0) bits.push(0);

    const codewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0;
      for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
      codewords.push(byte);
    }

    const pads = [0xec, 0x11];
    let p = 0;
    while (codewords.length < spec.data) {
      codewords.push(pads[p % 2]);
      p++;
    }

    const blocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let b = 0; b < spec.g1Blocks; b++) {
      const slice = Uint8Array.from(codewords.slice(offset, offset + spec.g1Data));
      blocks.push(slice);
      ecBlocks.push(rsEncode(slice, spec.ecPerBlock));
      offset += spec.g1Data;
    }

    const interleaved = [];
    const maxDataLen = spec.g1Data;
    for (let i = 0; i < maxDataLen; i++) {
      for (const blk of blocks) {
        if (i < blk.length) interleaved.push(blk[i]);
      }
    }
    for (let i = 0; i < spec.ecPerBlock; i++) {
      for (const ec of ecBlocks) interleaved.push(ec[i]);
    }

    return { ver, spec, codewords: interleaved };
  }

  function createMatrix(size) {
    return Array.from({ length: size }, () => new Int8Array(size).fill(-1));
  }

  function placeFinder(mat, reserved, r, c) {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const rr = r + dr;
        const cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= mat.length || cc >= mat.length) continue;
        reserved[rr][cc] = 1;
        if (dr === -1 || dr === 7 || dc === -1 || dc === 7) {
          mat[rr][cc] = 0;
        } else if (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)) {
          mat[rr][cc] = 1;
        } else {
          mat[rr][cc] = 0;
        }
      }
    }
  }

  function placeAlignment(mat, reserved, r, c) {
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const rr = r + dr;
        const cc = c + dc;
        reserved[rr][cc] = 1;
        mat[rr][cc] = Math.max(Math.abs(dr), Math.abs(dc)) === 1 ? 0 : 1;
      }
    }
  }

  function buildQRMatrix(text) {
    const { spec, codewords } = encodeBytes(text);
    const n = spec.size;
    const mat = createMatrix(n);
    const reserved = createMatrix(n);

    placeFinder(mat, reserved, 0, 0);
    placeFinder(mat, reserved, 0, n - 7);
    placeFinder(mat, reserved, n - 7, 0);

    for (let i = 8; i < n - 8; i++) {
      reserved[6][i] = 1;
      reserved[i][6] = 1;
      mat[6][i] = i % 2 === 0 ? 1 : 0;
      mat[i][6] = i % 2 === 0 ? 1 : 0;
    }

    if (spec.align.length) {
      for (const r of spec.align) {
        for (const c of spec.align) {
          if (reserved[r][c] === 1) continue;
          placeAlignment(mat, reserved, r, c);
        }
      }
    }

    // Dark module
    mat[n - 8][8] = 1;
    reserved[n - 8][8] = 1;

    // Reserve format info cells
    for (let i = 0; i < 9; i++) {
      if (i !== 6) {
        reserved[8][i] = 1;
        reserved[i][8] = 1;
      }
    }
    for (let i = n - 8; i < n; i++) {
      reserved[8][i] = 1;
      reserved[i][8] = 1;
    }

    // Place data bits (mask 0: (r + c) % 2 === 0)
    const allBits = [];
    for (const cw of codewords) {
      for (let b = 7; b >= 0; b--) allBits.push((cw >> b) & 1);
    }

    let bitIdx = 0;
    let up = true;
    for (let col = n - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      for (let step = 0; step < n; step++) {
        const row = up ? n - 1 - step : step;
        for (let dc = 0; dc < 2; dc++) {
          const c = col - dc;
          if (reserved[row][c] === 1) continue;
          const bit = bitIdx < allBits.length ? allBits[bitIdx++] : 0;
          mat[row][c] = (row + c) % 2 === 0 ? bit ^ 1 : bit;
        }
      }
      up = !up;
    }

    // Format string for ECC M (00) + Mask 0 (000) -> 00000 with BCH + XOR 0x5412 = 0x5412
    // Precomputed 15-bit format sequence for M + mask 0: 101010000010010 (MSB..LSB)
    const fmtBits = [1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0];
    // Top-left horizontal & vertical
    const tlH = [0, 1, 2, 3, 4, 5, 7, 8];
    for (let i = 0; i < 8; i++) mat[8][tlH[i]] = fmtBits[i];
    const tlV = [7, 5, 4, 3, 2, 1, 0];
    for (let i = 0; i < 7; i++) mat[tlV[i]][8] = fmtBits[8 + i];
    // Bottom-left vertical & top-right horizontal
    for (let i = 0; i < 7; i++) mat[n - 1 - i][8] = fmtBits[i];
    for (let i = 0; i < 8; i++) mat[8][n - 8 + i] = fmtBits[7 + i];

    return mat;
  }

  function renderSVG(text, sizePx) {
    const px = sizePx || 190;
    const mat = buildQRMatrix(text);
    const n = mat.length;
    const quiet = 2;
    const total = n + quiet * 2;
    let paths = '';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (mat[r][c] === 1) {
          paths += `M${c + quiet},${r + quiet}h1v1h-1z`;
        }
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="QR Booking Pass"><rect width="${total}" height="${total}" fill="#ffffff"/><path d="${paths}" fill="#042f2e"/></svg>`;
  }

  global.MCEQR = { renderSVG, buildQRMatrix };
})(window);
