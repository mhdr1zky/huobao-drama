import assert from 'node:assert/strict'
import { test } from 'node:test'
import { encodeQrMatrix, qrToSvgDataUri, qrToSvgMarkup } from '../app/utils/qr-svg.mjs'

function assertFinderPattern(modules, top, left) {
  for (let dr = 0; dr < 7; dr++) {
    for (let dc = 0; dc < 7; dc++) {
      const border = dr === 0 || dr === 6 || dc === 0 || dc === 6
      const center = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4
      const expected = border || center
      assert.equal(modules[top + dr][left + dc], expected, `Finder mismatch at (${top + dr},${left + dc})`)
    }
  }
}

test('encodeQrMatrix and qrToSvgMarkup generate valid QR codes for LAN URLs', () => {
  const urls = [
    'http://192.168.1.9',
    'http://192.168.1.9:3013',
    'http://aivideo.local:8080/drama/1/episode/1',
  ]

  for (const url of urls) {
    const { size, modules, version } = encodeQrMatrix(url)
    assert.equal(size, 21 + 4 * (version - 1))
    assert.equal(modules.length, size)
    assert.equal(modules[0].length, size)

    assertFinderPattern(modules, 0, 0)
    assertFinderPattern(modules, 0, size - 7)
    assertFinderPattern(modules, size - 7, 0)

    // Timing pattern alternating bits
    for (let i = 8; i < size - 8; i++) {
      assert.equal(modules[6][i], i % 2 === 0, `Horizontal timing mismatch at col ${i}`)
      assert.equal(modules[i][6], i % 2 === 0, `Vertical timing mismatch at row ${i}`)
    }

    const svg = qrToSvgMarkup(url, { margin: 3 })
    const total = size + 6
    assert.match(svg, new RegExp(`viewBox="0 0 ${total} ${total}"`))
    assert.match(svg, /<rect width="\d+" height="\d+" fill="#ffffff"\/>/)
    assert.match(svg, /<path d="M[^"]+" fill="#111214"\/>/)

    const uri = qrToSvgDataUri(url)
    assert.ok(uri.startsWith('data:image/svg+xml;utf8,'))
  }
})
