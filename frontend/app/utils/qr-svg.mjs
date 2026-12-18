/**
 * Minimal offline ISO/IEC 18004 QR Code SVG generator (Byte mode, ECC Level L, Versions 1–6).
 * Supports up to 134 UTF-8 bytes — ideal for LAN IP & local URLs without any network dependency.
 */

const VERSION_SPECS = [
  null,
  { version: 1, total: 26, data: 19, ecPerBlock: 7, blocks: 1, align: [] },
  { version: 2, total: 44, data: 34, ecPerBlock: 10, blocks: 1, align: [6, 18] },
  { version: 3, total: 70, data: 55, ecPerBlock: 15, blocks: 1, align: [6, 22] },
  { version: 4, total: 100, data: 80, ecPerBlock: 20, blocks: 1, align: [6, 26] },
  { version: 5, total: 134, data: 108, ecPerBlock: 26, blocks: 1, align: [6, 30] },
  { version: 6, total: 172, data: 136, ecPerBlock: 18, blocks: 2, align: [6, 34] },
]

// GF(256) with primitive polynomial 0x11d
const GF_EXP = new Uint8Array(512)
const GF_LOG = new Uint8Array(256)
{
  let x = 1
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x
    GF_LOG[x] = i
    x <<= 1
    if (x & 0x100) x ^= 0x11d
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255]
}

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0
  return GF_EXP[GF_LOG[a] + GF_LOG[b]]
}

function rsGeneratorPoly(degree) {
  let poly = [1]
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0)
    const factor = GF_EXP[i]
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j]
      next[j + 1] ^= gfMul(poly[j], factor)
    }
    poly = next
  }
  return poly
}

function rsComputeEc(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount)
  const buf = new Uint8Array(data.length + ecCount)
  buf.set(data, 0)
  for (let i = 0; i < data.length; i++) {
    const coef = buf[i]
    if (coef === 0) continue
    for (let j = 0; j < gen.length; j++) {
      buf[i + j] ^= gfMul(gen[j], coef)
    }
  }
  return buf.slice(data.length)
}

function encodeDataCodewords(bytes, spec) {
  const bits = []
  const pushBits = (value, length) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >> i) & 1)
  }

  // Byte mode indicator (0100) + 8-bit character count (versions 1–9)
  pushBits(0b0100, 4)
  pushBits(bytes.length, 8)
  for (const byte of bytes) pushBits(byte, 8)

  const maxBits = spec.data * 8
  const terminatorLen = Math.min(4, maxBits - bits.length)
  pushBits(0, terminatorLen)

  while (bits.length % 8 !== 0) bits.push(0)

  const codewords = []
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0
    for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j]
    codewords.push(val)
  }

  const pads = [0xec, 0x11]
  let padIdx = 0
  while (codewords.length < spec.data) {
    codewords.push(pads[padIdx % 2])
    padIdx++
  }

  // Split into RS blocks (for v1..v6 ECC-L, blocks are uniform size)
  const blockLen = spec.data / spec.blocks
  const dataBlocks = []
  const ecBlocks = []
  for (let b = 0; b < spec.blocks; b++) {
    const slice = Uint8Array.from(codewords.slice(b * blockLen, (b + 1) * blockLen))
    dataBlocks.push(slice)
    ecBlocks.push(rsComputeEc(slice, spec.ecPerBlock))
  }

  const interleaved = []
  for (let i = 0; i < blockLen; i++) {
    for (let b = 0; b < spec.blocks; b++) interleaved.push(dataBlocks[b][i])
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) interleaved.push(ecBlocks[b][i])
  }
  return interleaved
}

function createEmptyGrid(size) {
  return {
    size,
    modules: Array.from({ length: size }, () => new Array(size).fill(false)),
    reserved: Array.from({ length: size }, () => new Array(size).fill(false)),
  }
}

function setFunctionModule(grid, r, c, dark) {
  if (r < 0 || c < 0 || r >= grid.size || c >= grid.size) return
  grid.modules[r][c] = dark
  grid.reserved[r][c] = true
}

function placeFinder(grid, top, left) {
  for (let dr = -1; dr <= 7; dr++) {
    for (let dc = -1; dc <= 7; dc++) {
      const r = top + dr
      const c = left + dc
      if (r < 0 || c < 0 || r >= grid.size || c >= grid.size) continue
      const inOuter = dr === 0 || dr === 6 || dc === 0 || dc === 6
      const inInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4
      const inSep = dr === -1 || dr === 7 || dc === -1 || dc === 7
      setFunctionModule(grid, r, c, !inSep && (inOuter || inInner))
    }
  }
}

function placeAlignment(grid, centerR, centerC) {
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const dist = Math.max(Math.abs(dr), Math.abs(dc))
      setFunctionModule(grid, centerR + dr, centerC + dc, dist !== 1)
    }
  }
}

function placeFunctionPatterns(grid, spec) {
  const { size } = grid
  placeFinder(grid, 0, 0)
  placeFinder(grid, 0, size - 7)
  placeFinder(grid, size - 7, 0)

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    const dark = i % 2 === 0
    setFunctionModule(grid, 6, i, dark)
    setFunctionModule(grid, i, 6, dark)
  }

  // Alignment patterns
  if (spec.align.length >= 2) {
    for (const r of spec.align) {
      for (const c of spec.align) {
        if (grid.reserved[r][c]) continue
        placeAlignment(grid, r, c)
      }
    }
  }

  // Dark module
  setFunctionModule(grid, 4 * spec.version + 9, 8, true)

  // Reserve format info cells
  for (let i = 0; i <= 8; i++) {
    if (!grid.reserved[8][i]) setFunctionModule(grid, 8, i, false)
    if (!grid.reserved[i][8]) setFunctionModule(grid, i, 8, false)
  }
  for (let i = size - 8; i < size; i++) {
    setFunctionModule(grid, 8, i, false)
    if (i < size && i >= size - 7) setFunctionModule(grid, i, 8, false)
  }
}

function placeCodewords(grid, codewords) {
  const bits = []
  for (const cw of codewords) {
    for (let i = 7; i >= 0; i--) bits.push((cw >> i) & 1)
  }
  let bitIdx = 0
  let up = true
  for (let right = grid.size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let step = 0; step < grid.size; step++) {
      const r = up ? grid.size - 1 - step : step
      for (let offset = 0; offset < 2; offset++) {
        const c = right - offset
        if (grid.reserved[r][c]) continue
        grid.modules[r][c] = bitIdx < bits.length ? bits[bitIdx] === 1 : false
        bitIdx++
      }
    }
    up = !up
  }
}

function maskBit(mask, r, c) {
  switch (mask) {
    case 0: return (r + c) % 2 === 0
    case 1: return r % 2 === 0
    case 2: return c % 3 === 0
    case 3: return (r + c) % 3 === 0
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0
    default: return false
  }
}

function formatInfoBits(mask) {
  const data = (1 << 3) | mask // ECC Level L = 01
  let d = data << 10
  for (let i = 4; i >= 0; i--) {
    if (d & (1 << (i + 10))) d ^= 0x537 << i
  }
  return ((data << 10) | d) ^ 0x5412
}

function applyMaskAndFormat(baseGrid, mask) {
  const { size } = baseGrid
  const modules = baseGrid.modules.map((row, r) =>
    row.map((val, c) => (baseGrid.reserved[r][c] ? val : (maskBit(mask, r, c) ? !val : val))),
  )
  const fmt = formatInfoBits(mask)
  const bit = idx => ((fmt >> idx) & 1) === 1

  // Copy 1 (top-left)
  for (let i = 0; i <= 5; i++) modules[8][i] = bit(14 - i)
  modules[8][7] = bit(8)
  modules[8][8] = bit(7)
  modules[7][8] = bit(6)
  for (let i = 0; i <= 5; i++) modules[5 - i][8] = bit(5 - i)

  // Copy 2 (bottom-left & top-right)
  for (let i = 0; i < 7; i++) modules[size - 1 - i][8] = bit(14 - i)
  for (let i = 0; i < 8; i++) modules[8][size - 8 + i] = bit(7 - i)

  return modules
}

function penaltyScore(modules) {
  const size = modules.length
  let score = 0

  // Rule 1: 5+ consecutive same-color modules in row/col
  for (let r = 0; r < size; r++) {
    let runRow = 1
    let runCol = 1
    for (let c = 1; c < size; c++) {
      if (modules[r][c] === modules[r][c - 1]) runRow++
      else {
        if (runRow >= 5) score += 3 + (runRow - 5)
        runRow = 1
      }
      if (modules[c][r] === modules[c - 1][r]) runCol++
      else {
        if (runCol >= 5) score += 3 + (runCol - 5)
        runCol = 1
      }
    }
    if (runRow >= 5) score += 3 + (runRow - 5)
    if (runCol >= 5) score += 3 + (runCol - 5)
  }

  // Rule 2: 2x2 blocks
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = modules[r][c]
      if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
        score += 3
      }
    }
  }

  // Rule 3: 1:1:3:1:1 finder-like pattern with 4 light modules on either side
  const matchesPattern = (line, start, rev) => {
    const pat = rev ? [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1] : [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0]
    for (let k = 0; k < 11; k++) {
      if ((line[start + k] ? 1 : 0) !== pat[k]) return false
    }
    return true
  }
  for (let r = 0; r < size; r++) {
    const row = modules[r]
    const col = modules.map(m => m[r])
    for (let i = 0; i <= size - 11; i++) {
      if (matchesPattern(row, i, false) || matchesPattern(row, i, true)) score += 40
      if (matchesPattern(col, i, false) || matchesPattern(col, i, true)) score += 40
    }
  }

  // Rule 4: dark ratio balance
  let darkCount = 0
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) if (modules[r][c]) darkCount++
  }
  const pct = (darkCount * 100) / (size * size)
  const k = Math.min(Math.abs(Math.floor(pct / 5) * 5 - 50), Math.abs(Math.ceil(pct / 5) * 5 - 50))
  score += Math.floor(k / 5) * 10
  return score
}

export function encodeQrMatrix(text) {
  const bytes = new TextEncoder().encode(String(text ?? ''))
  // Reserve 4-bit mode + 8-bit length -> max capacity per version = data - 2 bytes
  const spec = VERSION_SPECS.slice(1).find(s => bytes.length <= s.data - 2)
  if (!spec) {
    throw new Error(`QR payload terlalu panjang (${bytes.length} byte, maks 134 byte)`)
  }
  const size = 21 + 4 * (spec.version - 1)
  const grid = createEmptyGrid(size)
  placeFunctionPatterns(grid, spec)
  const codewords = encodeDataCodewords(bytes, spec)
  placeCodewords(grid, codewords)

  let bestMask = 0
  let bestModules = applyMaskAndFormat(grid, 0)
  let bestPenalty = penaltyScore(bestModules)
  for (let mask = 1; mask < 8; mask++) {
    const candidate = applyMaskAndFormat(grid, mask)
    const p = penaltyScore(candidate)
    if (p < bestPenalty) {
      bestPenalty = p
      bestMask = mask
      bestModules = candidate
    }
  }
  return { size, modules: bestModules, version: spec.version, mask: bestMask }
}

export function qrToSvgMarkup(text, { margin = 3, darkColor = '#111214', lightColor = '#ffffff' } = {}) {
  const { size, modules } = encodeQrMatrix(text)
  const total = size + margin * 2
  const parts = []
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c]) parts.push(`M${c + margin},${r + margin}h1v1h-1z`)
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="QR Code"><rect width="${total}" height="${total}" fill="${lightColor}"/><path d="${parts.join('')}" fill="${darkColor}"/></svg>`
}

export function qrToSvgDataUri(text, options) {
  return `data:image/svg+xml;utf8,${encodeURIComponent(qrToSvgMarkup(text, options))}`
}
