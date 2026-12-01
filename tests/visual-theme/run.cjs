const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { createRequire } = require('node:module')
const build = require('./build.cjs')
const compare = require('./compare.cjs')
const { openSession, sample, projectHeader, taskHeader } = require('./browser.cjs')
const interactions = require('./interactions.cjs')

async function toggle(session, theme) {
  const { go, page } = session
  await go('center')
  const entry = page.locator('.theme-toggle:visible').first()
  const account = page.getByText('账号设置', { exact: true })
  await entry.or(account).first().waitFor()
  if (!await entry.isVisible()) await account.click()
  await entry.waitFor()
  const appearance = () => entry.evaluate(el => ({
    stored: localStorage.getItem('uni-task-theme'), primary: getComputedStyle(el).getPropertyValue('--color-primary').trim(),
    label: el.innerText, root: document.body.dataset.theme
  }))
  const previous = await appearance()
  await entry.click()
  const selected = id => localStorage.getItem('uni-task-theme') === id
  await page.waitForFunction(selected, theme)
  await page.waitForFunction(previous => [...document.querySelectorAll('.theme-toggle')].some(el =>
    el.getClientRects().length && getComputedStyle(el).getPropertyValue('--color-primary').trim() !== previous), previous.primary)
  const live = await appearance()
  assert.notEqual(live.primary, previous.primary, '设置控件实际继承的主题色应在点击后立即切换')
  await page.reload({ waitUntil: 'load' })
  await entry.waitFor()
  const restored = await appearance()
  assert.equal(restored.stored, theme, '重新载入后应恢复存储的主题')
  assert.equal(restored.primary, live.primary, '重新载入后应恢复控件实际继承的主题色')
  return { previous, live, restored }
}

function blueChecks(normal, blue, width, extra) {
  const checks = extra ? [
    ['project-form', '.uni-button-group .uni-button', 'backgroundColor'],
    ['project-focus-text', '.uni-container .uni-easyinput__content', 'borderTopColor'],
    ['task-form', '.task-add-page .card-header .uni-icons', 'color'],
    ['task-focus-text', '.task-add-page .uni-easyinput__content .content-clear-icon', 'color'],
    ...(width < 800 ? [['fab-actions', '.mobile-fab .uni-fab__circle', 'backgroundColor']] : [])
  ] : [
    ['projects', projectHeader, 'backgroundImage'], ['login', '.uni-btn', 'backgroundColor'],
    ['tasks', '.task-item-wrapper .uni-checkbox-input', 'borderTopColor'],
    ['checkbox-checked', '.subtask-checkbox .uni-checkbox-input:has(svg) svg path', 'fill'],
    ['filter', '.filter-popup__btn--confirm', 'backgroundColor'], ['select-hover', '.uni-select__selector-item:hover', 'color']
  ]
  if (!extra) checks.push(width >= 800 ? ['tasks', taskHeader, 'backgroundImage'] :
    ['projects', '.uni-tabbar__item:has-text("项目") .uni-tabbar__label', 'color'])
  return checks.map(([state, selector, property]) => {
    const before = normal[state][selector][property]
    const after = blue[state][selector][property]
    return { state, selector, property, before, after, expected: interactions.blue, pass: before !== after && after.includes(interactions.blue) }
  })
}

async function main() {
  const [mode, source, artifacts, suite = 'pages'] = process.argv.slice(2)
  if (!['baseline', 'repeat', 'after'].includes(mode) || !source || !artifacts || !['pages', 'interactions'].includes(suite)) {
    throw Error('用法：node tests/visual-theme/run.cjs baseline|repeat|after <项目路径> <临时产物目录> [interactions]')
  }
  const extra = suite === 'interactions'
  const widths = extra ? [1440, 390] : [1440, 390, 799, 800]
  const project = fs.realpathSync(source)
  const output = fs.realpathSync(artifacts)
  const tmp = fs.realpathSync(os.tmpdir())
  if (!output.startsWith(tmp + path.sep) || output === project || output.startsWith(project + path.sep)) {
    throw Error('产物目录须在系统临时目录中，并位于项目以外。')
  }
  const baseline = path.join(output, 'baseline')
  if (mode === 'baseline' && fs.existsSync(baseline)) throw Error(`已有基线 ${baseline}，请使用 repeat 复测。`)
  const read = file => JSON.parse(fs.readFileSync(file, 'utf8'))
  const prior = mode === 'baseline' ? null : read(path.join(baseline, 'report.json'))
  if (prior && (prior.suite || 'pages') !== suite) throw Error('请选择本套件的基线目录')
  const tools = createRequire(path.join(output, 'tools/package.json'))
  const { chromium } = tools('playwright')
  const { PNG } = tools('pngjs')
  const dir = fs.mkdtempSync(path.join(output, `${mode}-`))
  console.log(`本轮产物 ${dir}`)
  const { dist, compilerVersion } = build(project, dir, extra ? ['pages/opendb-projects/add', 'pages/opendb-task/add'] : [])
  const browser = await chromium.launch({ channel: 'chrome', executablePath: process.env.CHROME_PATH,
    args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND', '--disable-gpu',
      '--disable-partial-raster', '--run-all-compositor-stages-before-draw', '--force-color-profile=srgb'] })
  const environment = { browser: browser.version(), compiler: compilerVersion, playwright: tools('playwright/package.json').version,
    platform: process.platform, arch: process.arch, release: os.release(), raster: 'software-srgb' }
  const report = { mode, suite, environment, dist: path.relative(dir, dist), head: execFileSync('git', ['-C', project, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    widths: {}, errors: [] }
  try {
    if (prior) report.environmentChanges = Object.keys(environment).filter(key => environment[key] !== prior.environment[key])
    const runs = await Promise.allSettled(widths.map(async width => {
      const session = await openSession(browser, dist, width, extra && width === 390)
      session.baseline = mode !== 'after'
      await session.page.clock.setFixedTime(new Date('2026-11-30T02:00:00Z'))
      const row = report.widths[width] = {}
      const normal = path.join(dir, 'default')
      const take = phase => {
        if (extra) (row.actions ||= {})[phase] = session.observations = {}
        return sample(session, path.join(dir, phase), extra ? interactions.scenarios : undefined)
      }
      const change = theme => extra ? interactions.switchAndReturn(session, theme, dir) : toggle(session, theme)
      try {
        const initial = await take('default')
        row.samples = Object.keys(initial).length
        const defaultTheme = await session.page.evaluate(() => localStorage.getItem('uni-task-theme'))
        assert.ok(defaultTheme === null || defaultTheme === 'default', '全新浏览器上下文的默认主题不正确')
        if (prior) row.baseline = compare(PNG, path.join(baseline, 'default'), normal, path.join(dir, 'diff-baseline'), width,
          mode === 'after' && session.settingsHasToggle)
        if (mode === 'after') {
          row.blueSwitch = await change('blue')
          const blue = await take('blue')
          row.blueChecks = blueChecks(initial, blue, width, extra)
          row.returnSwitch = await change('default')
          const roundtrip = path.join(dir, 'roundtrip')
          await take('roundtrip')
          row.roundtrip = compare(PNG, normal, roundtrip, path.join(dir, 'diff-roundtrip'), width, false)
        }
      } catch (e) {
        await session.page.screenshot({ path: path.join(dir, `${width}-error.png`) }).catch(() => {})
        throw Error(`${width}px ${e.message}`)
      } finally {
        row.traffic = session.traffic()
        await session.ctx.close()
      }
    }))
    report.errors = runs.filter(r => r.status === 'rejected').map(r => r.reason.message)
  } catch (e) { report.errors.push(e.message) }
  finally { await browser.close() }
  for (const [width, row] of Object.entries(report.widths)) {
    for (const [phase, actions] of Object.entries(row.actions || {})) {
      for (const p of actions.priority || []) if (!p.pass) report.errors.push(`${width}px ${phase} 优先级 ${p.actual}，预期 ${p.expected}`)
      const reference = prior?.widths[width]?.actions?.default
      for (const [i, fab] of (actions.fab || []).entries()) {
        if (reference?.fab?.[i]?.centerTouch && !fab.centerTouch) report.errors.push(`${width}px ${phase} FAB 中心触摸未打开菜单`)
      }
      for (const table of ['opendb-projects', 'opendb-task']) {
        if (reference?.[table]?.blockedInFixture === 0 && actions[table]?.blockedInFixture > 0) {
          report.errors.push(`${width}px ${phase} ${table} 的空表单由前端拦截变为写入尝试`)
        }
      }
    }
    for (const change of [row.blueSwitch, row.returnSwitch]) {
      if (change?.pass === false) report.errors.push(`${width}px 返回上一页 ${change.theme} 实际渐变 ${change.after}`)
    }
    for (const phase of ['baseline', 'roundtrip']) {
      const changes = (row[phase] || []).filter(r => r.pixels || r.styleChanges.length)
      if (changes.length) report.errors.push(`${width}px ${phase} ${changes.map(r => `${r.state}(${r.pixels}px/${r.styleChanges.length}项样式)`).join(', ')}`)
    }
    for (const check of row.blueChecks || []) {
      if (!check.pass) report.errors.push(`${width}px 蓝色主题 ${check.state} ${check.selector} ${check.property} ${check.before} -> ${check.after}`)
    }
  }
  fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report, null, 2))
  if (report.errors.length) throw Error(report.errors.join('\n') + `\n报告 ${dir}/report.json`)
  if (mode === 'baseline') fs.renameSync(dir, baseline)
  console.log(`${mode} 通过，${Object.values(report.widths).reduce((n, row) => n + row.samples, 0)} 个采样状态。报告 ${mode === 'baseline' ? baseline : dir}/report.json`)
}

main().catch(e => { console.error(e.message); process.exitCode = 1 })
