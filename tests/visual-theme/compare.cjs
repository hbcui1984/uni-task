const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { isDeepStrictEqual } = require('node:util')

module.exports = function compare(PNG, before, after, diffDir, width, settingsEntry) {
  const styles = dir => JSON.parse(fs.readFileSync(path.join(dir, `${width}-styles.json`), 'utf8'))
  const old = styles(before)
  const current = styles(after)
  assert.deepEqual(Object.keys(old).sort(), Object.keys(current).sort(), '采样状态集合变化')
  const results = []
  for (const state of Object.keys(old)) {
    const filename = `${width}-${state}.png`
    const excludeToggle = state === 'settings' && settingsEntry
    const afterFile = excludeToggle ? `${width}-settings-existing.png` : filename
    const afterStyles = excludeToggle ? JSON.parse(fs.readFileSync(path.join(after, `${width}-settings-existing.json`))) : current[state]
    const first = fs.readFileSync(path.join(before, filename))
    const second = fs.readFileSync(path.join(after, afterFile))
    const w = Math.max(first.readUInt32BE(16), second.readUInt32BE(16))
    const h = Math.max(first.readUInt32BE(20), second.readUInt32BE(20))
    const styleChanges = []
    for (const selector of Object.keys(old[state])) {
      const left = old[state][selector]
      const right = afterStyles[selector] || {}
      for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
        if (!isDeepStrictEqual(left[key], right[key])) styleChanges.push({ selector, key, before: left[key], after: right[key] })
      }
    }
    let pixels = 0
    let bounds = null
    if (!first.equals(second)) {
      const a = PNG.sync.read(first)
      const b = PNG.sync.read(second)
      const diff = new PNG({ width: w, height: h })
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * a.width + x) * 4
          const j = (y * b.width + x) * 4
          const k = (y * w + x) * 4
          const different = x >= a.width || y >= a.height || x >= b.width || y >= b.height || a.data.readUInt32BE(i) !== b.data.readUInt32BE(j)
          if (different) {
            pixels++
            bounds ||= [x, y, x, y]
            bounds = [Math.min(bounds[0], x), Math.min(bounds[1], y), Math.max(bounds[2], x), y]
            diff.data.writeUInt32BE(0xf51b49ff, k)
          } else {
            const grey = Math.round(170 + (b.data[j] + b.data[j + 1] + b.data[j + 2]) / 9)
            diff.data.fill(grey, k, k + 3)
            diff.data[k + 3] = 255
          }
        }
      }
      if (pixels) {
        fs.mkdirSync(diffDir, { recursive: true })
        fs.writeFileSync(path.join(diffDir, filename), PNG.sync.write(diff))
      }
    }
    results.push({ state, pixels, total: w * h, bounds, styleChanges, excludedSelector: excludeToggle ? '.theme-toggle' : null })
  }
  return results
}
