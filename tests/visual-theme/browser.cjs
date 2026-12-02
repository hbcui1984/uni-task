const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const fixture = require('./fixture.cjs')

const projectHeader = '.workspace-list-page .workspace-list-header'
const taskHeader = '.pc-page-header.workspace-list-header'

async function listHeaders(session) {
  if (session.baseline && !await session.page.locator('.workspace-list-page:visible').count()) {
    return { project: '.uni-header', toolbar: '.container > .task-actions' }
  }
  return { project: projectHeader, toolbar: taskHeader }
}

const origin = 'http://127.0.0.1:48291'
const routes = { projects: '/pages/opendb-projects/list', tasks: '/pages/opendb-task/list?id=p-one&name=Orchid%20Studio',
  detail: '/pages/opendb-task/detail?id=t-review&pid=p-one', login: '/uni_modules/uni-id-pages/pages/login/login-withpwd',
  center: '/pages/ucenter/ucenter', settings: '/pages/ucenter/settings/settings' }
const fileTypes = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg', '.gif': 'image/gif', '.json': 'application/json' }

async function openSession(browser, dist, width, hasTouch = false, fixtureData) {
  const height = width === 390 ? 844 : 900
  const ctx = await browser.newContext({ viewport: { width, height }, screen: { width, height }, deviceScaleFactor: 1,
    locale: 'zh-CN', timezoneId: 'Asia/Shanghai', colorScheme: 'light', serviceWorkers: 'block', hasTouch })
  const faults = []
  let blockedShadow = 0
  let served = 0
  await ctx.addInitScript(fixture, fixtureData)
  // 每个 HTTP 请求都从编译目录 fulfill；连本机 TCP 服务也无需启动。
  await ctx.route('**/*', async route => {
    const req = route.request()
    const url = new URL(req.url())
    const relative = decodeURIComponent(url.pathname).slice(1)
    const isPage = req.isNavigationRequest() && Object.values(routes).some(r => r.split('?')[0] === url.pathname)
    const file = path.resolve(dist, isPage || url.pathname === '/' ? 'index.html' : relative)
    if (url.origin !== origin || req.method() !== 'GET' || !file.startsWith(dist + path.sep) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) {
      faults.push(`拦截 ${req.method()} ${url.origin}${url.pathname}`)
      return route.abort('blockedbyclient')
    }
    served++
    await route.fulfill({ path: file, contentType: fileTypes[path.extname(file)] || 'application/octet-stream', headers: {
      'Content-Security-Policy': "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-src 'none'; object-src 'none'"
    } })
  })
  await ctx.routeWebSocket('**/*', socket => { faults.push('拦截 WebSocket'); return socket.close() })
  const page = await ctx.newPage()
  page.setDefaultTimeout(6500)
  page.on('pageerror', e => { faults.push(e.message); console.error(e.message) })
  page.on('console', msg => {
    if (msg.type() !== 'error') return
    if (msg.text().startsWith("Loading the image 'https://cdn.dcloud.net.cn/img/shadow-grey.png' violates")) blockedShadow++
    else faults.push(msg.text())
  })
  const go = async key => {
    await page.mouse.move(2, height - 2)
    await page.goto(origin + routes[key], { waitUntil: 'load' })
  }
  return { page, ctx, faults, width, height, go, traffic: () => ({ fulfilledFromDisk: served, blockedShadow, faults }) }
}

const properties = ['color', 'backgroundColor', 'backgroundImage', 'borderTopColor', 'borderTopWidth', 'borderRadius',
  'boxShadow', 'outlineColor', 'fill', 'opacity', 'transform', 'fontFamily', 'fontWeight', 'fontSize', 'lineHeight', 'padding', 'display']

function settle(page) {
  return page.evaluate(async () => {
    await document.fonts.ready
    await Promise.allSettled([...document.images].filter(img => img.currentSrc && img.loading !== 'lazy').map(img => img.decode()))
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
    const animations = document.getAnimations().filter(a => Number.isFinite(a.effect.getComputedTiming().endTime))
    await Promise.allSettled(animations.map(a => a.finished))
  })
}

async function sample(session, dir, scenarios = samplePages) {
  const { page, width } = session
  const styles = {}
  const one = s => page.locator(s).first()
  const shot = async (name, selectors, clip, record = true) => {
    await settle(page)
    const target = clip ? one(clip) : page
    const options = { animations: 'disabled', caret: 'hide' }
    let previous = await target.screenshot(options)
    for (let attempt = 0; ; attempt++) {
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))
      const frame = await target.screenshot(options)
      if (frame.equals(previous)) {
        fs.writeFileSync(path.join(dir, `${width}-${name}.png`), frame)
        break
      }
      if (attempt === 5) throw Error(`${name} 连续截图未稳定`)
      previous = frame
    }
    const entries = {}
    for (const selector of selectors) {
      const [css, pseudo] = selector.split('::')
      const el = one(css)
      await el.waitFor({ state: 'visible' })
      entries[selector] = await el.evaluate((e, { properties, pseudo, clip }) => {
        const style = getComputedStyle(e, pseudo && '::' + pseudo)
        const box = e.getBoundingClientRect()
        return { box: clip ? [box.width, box.height] : [box.x, box.y, box.width, box.height], src: e.getAttribute('src') ?? undefined,
          ...Object.fromEntries(properties.map(p => [p, style[p]])) }
      }, { properties, pseudo, clip })
    }
    if (record) styles[name] = entries
    return entries
  }
  fs.mkdirSync(dir, { recursive: true })
  try {
    await scenarios(session, shot, dir)
    assert.deepEqual(session.faults, [], '页面错误或非构建资源请求')
    fs.writeFileSync(path.join(dir, `${width}-styles.json`), JSON.stringify(styles, null, 2))
    return styles
  } catch (e) {
    fs.writeFileSync(path.join(dir, `${width}-partial-styles.json`), JSON.stringify(styles, null, 2))
    await page.screenshot({ path: path.join(dir, `${width}-failure.png`) }).catch(() => {})
    const text = (await page.locator('body').innerText().catch(() => '')).slice(0, 650)
    throw Error(`${page.url()}，已采集 ${Object.keys(styles).join(', ')}\n${text}\n${session.faults.join('\n')}\n${e.message}`)
  }
}

async function samplePages(session, shot, dir) {
    const { page, width, height, go } = session
    const one = s => page.locator(s).first()
    const neutral = () => page.mouse.move(2, height - 2)
    await go('projects')
    await page.getByText('Paper Atlas', { exact: true }).waitFor()
    const tab = '.uni-tabbar__item:has-text("项目")'
    const headers = await listHeaders(session)
    const projectButton = `${headers.project} .uni-button`
    await shot('projects', [headers.project, projectButton, '.uni-list-item', '.archived-link',
      ...(width < 800 ? [tab + ' .uni-tabbar__label', tab + ' img'] : ['.navbar .nav-item'])])
    await one(projectButton).hover()
    await shot('projects-hover', [projectButton + ':hover'])

    await go('tasks')
    await page.getByText('Review navigation', { exact: true }).waitFor()
    assert.equal(await page.locator('.task-item-wrapper').count(), 3)
    const wide = width >= 800
    const pcRows = width >= 768
    const toolbar = wide ? headers.toolbar : '.mobile-task-header'
    const trigger = wide ? '.filter-trigger' : '.mobile-filter-btn'
    const checkbox = '.task-item-wrapper .uni-checkbox-input'
    assert.equal(await one('.pc-page-header').isVisible(), wide)
    assert.equal(await one('.mobile-task-header').isVisible(), !wide)
    assert.equal(await one('.task-item-mobile').isVisible(), !pcRows)
    const controls = wide ? ['.add-task-btn', '.add-task-btn .uni-icons', '.add-group-btn', '.add-group-btn .uni-icons'] : ['.mobile-btn-label']
    await shot('tasks', [toolbar, ...controls, trigger, checkbox, '.task-item-wrapper .task-title', '.group-header', '.bottom-link'])
    await one(checkbox).hover()
    await shot('checkbox-hover', [checkbox + ':hover', '.task-item-wrapper:hover'])
    if (wide) {
      await one('.add-group-btn').hover()
      await shot('toolbar-hover', ['.add-group-btn:hover', '.add-group-btn:hover .uni-icons'])
    }
    if (pcRows) {
      await one('.priority-tag').click()
      await one('.priority-option--selected').waitFor()
      await neutral()
      await shot('priority-selected', ['.priority-option--selected', '.priority-option--selected .uni-icons'])
      await page.locator('.dropdown-backdrop').click({ position: { x: 3, y: height - 12 } })
    }
    // 图标自身处理点击；点按钮内边距可命中页面绑定的筛选事件。
    await one(trigger).click({ position: { x: 5, y: 5 } })
    await one('.filter-popup__title').waitFor()
    // uni-transition 在定时器中启动，元素有尺寸时遮罩仍可能完全透明。
    await page.waitForFunction(() => {
      let el = document.querySelector('.filter-popup')
      if (!el) return false
      while (el) {
        if (getComputedStyle(el).opacity !== '1') return false
        el = el.parentElement
      }
      return true
    })
    await neutral()
    await shot('filter', ['.filter-popup', '.filter-popup__btn--confirm', '.filter-popup__btn--reset', '.uni-select'])
    await page.locator('.filter-popup .uni-select__input-box').nth(1).click()
    const option = page.locator('.uni-select__selector-item').filter({ hasText: '较高' })
    await option.hover()
    await shot('select-hover', ['.uni-select__selector', '.uni-select__selector-item:hover', '.uni-select__selector-item:hover uni-text'])
    await option.click()
    await one('.filter-popup__btn--confirm').click()
    await one('.filter-popup').waitFor({ state: 'hidden' })
    await page.waitForFunction(() => document.querySelectorAll('.task-item-wrapper').length === 1)
    await neutral()
    await shot('filter-active', [`${trigger}--active`, checkbox, '.task-item-wrapper .task-title'])

    await go('detail')
    await page.getByText('Review complete', { exact: true }).waitFor()
    await shot('detail', ['.task-header-card', '.task-checkbox .uni-checkbox-input', '.priority-badge', '.assignee-selector'])
    const checked = '.subtask-checkbox .uni-checkbox-input:has(svg)'
    await one(checked).scrollIntoViewIfNeeded()
    await shot('checkbox-checked', [checked, checked + ' svg path', '.subtask-title.task-completed'])

    await go('login')
    await one('.uni-btn').waitFor()
    await shot('login', ['.uni-content', '.uni-btn', '.link', '.input-box'])
    await one('.uni-btn').hover()
    await shot('login-hover', ['.uni-btn:hover'])

    await go('settings')
    await one('.bottom-back').waitFor()
    session.settingsHasToggle = await one('.theme-toggle').isVisible()
    const settingsControls = ['.bottom-back', '.bottom-back-text']
    await shot('settings', settingsControls)
    if (session.settingsHasToggle) {
      const hidden = await page.addStyleTag({ content: '.theme-toggle { display: none !important }' })
      try {
        const existing = await shot('settings-existing', settingsControls, null, false)
        fs.writeFileSync(path.join(dir, `${width}-settings-existing.json`), JSON.stringify(existing, null, 2))
      } finally { await hidden.evaluate(el => el.remove()) }
    }
    // 新增设置入口可能推移已有控件；单独比较已有行和按钮的像素。
    const account = '.content .uni-list-item:has-text("个人信息")'
    await shot('settings-account', [account], account)
    await shot('settings-login', ['.bottom-back', '.bottom-back-text'], '.bottom-back')
}

module.exports = { openSession, sample, routes, listHeaders, projectHeader, taskHeader, settle }
