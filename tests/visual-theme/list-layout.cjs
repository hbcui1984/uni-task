const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { chromium } = require('playwright')
const build = require('./build.cjs')
const { openSession, taskHeader, settle } = require('./browser.cjs')

const widths = [320, 375, 390, 767, 768, 799, 800, 1200, 1279, 1280, 1440, 1920]
const colors = { default: 'rgb(66, 185, 131)', blue: 'rgb(52, 120, 212)' }
const sameEdges = (a, b) => a && b && a.every((n, i) => Math.abs(n - b[i]) <= 1)

function measure(root, { projects, before, taskHeader }) {
  const visible = selector => [...root.querySelectorAll(selector)].filter(el => el.getBoundingClientRect().height > 0)
  const first = selector => visible(selector)[0]
  const edges = el => el ? [el.getBoundingClientRect().left, el.getBoundingClientRect().right] : null
  const width = document.documentElement.clientWidth
  const desktop = first('.pc-page-header')
  const header = projects ? first(before ? '.uni-header' : '.workspace-list-header') :
    first(before ? '.pc-page-header, .custom-navbar' : `${taskHeader}, .custom-navbar`)
  const toolbar = projects ? first('.uni-button')?.parentElement :
    first('.mobile-task-header') || (before ? first(':scope > .task-actions') : desktop)
  const content = first(projects ? '.project-items' : '.task-list-container')
  const cards = visible(projects ? '.uni-list-item' : '.task-group')
  const footer = first(projects ? '.archived-link' : '.bottom-links')
  const links = projects ? [footer] : visible('.bottom-link')
  const title = Array.from(header?.querySelectorAll('uni-text,h1,h2') || []).find(el =>
    el.textContent.trim() === (projects ? '我的项目' : 'Orchid Studio'))
  const font = el => el && ['fontSize', 'fontWeight', 'color'].map(key => getComputedStyle(el)[key])
  const headerStyle = header && getComputedStyle(header)
  const controls = {}
  const elements = [root, root.closest('uni-page-body'), content, ...cards, header, toolbar, footer, ...links]
  for (const key of projects ? ['uni-button'] : ['pc-back-btn', 'add-task-btn', 'add-group-btn', 'filter-trigger', 'mobile-filter-btn', 'nav-action-btn']) {
    const el = first('.' + key)
    if (!el) continue
    elements.push(el)
    const r = el.getBoundingClientRect(), h = header?.getBoundingClientRect()
    controls[key] = { edges: edges(el), inHeader: !!header?.contains(el) && r.left >= h.left - 1 && r.right <= h.right + 1 && r.top >= h.top - 1 && r.bottom <= h.bottom + 1 }
  }
  const popup = first('.filter-popup'), fab = first('.mobile-fab .uni-fab__circle')
  const boxes = [...elements, popup, fab].filter(Boolean)
  return { page: projects ? 'projects' : 'tasks', width, root: edges(root), content: edges(content), cards: cards.map(edges), footer: edges(footer), links: links.map(edges),
    header: edges(header), toolbar: edges(toolbar), controls, gradient: headerStyle?.backgroundImage,
    toolbarGradient: toolbar && getComputedStyle(toolbar).backgroundImage,
    headerPadding: headerStyle && [parseFloat(headerStyle.paddingLeft), parseFloat(headerStyle.paddingRight)],
    headerInsetTop: header && header.getBoundingClientRect().top - root.getBoundingClientRect().top,
    title: font(title), subtitle: font(title?.nextElementSibling), primary: getComputedStyle(root).getPropertyValue('--color-primary').trim(),
    desktop: !!desktop, mobileBar: !!first('.mobile-task-header'), fab: edges(fab), popup: edges(popup),
    pcRows: visible('.task-item-wrapper .priority-tag').length, mobileRows: visible('.task-item-mobile').length,
    overflow: { document: document.documentElement.scrollWidth - width, local: Math.max(...boxes.map(el => el.scrollWidth - el.clientWidth)),
      left: Math.max(0, ...boxes.map(el => -edges(el)[0])), right: Math.max(0, ...boxes.map(el => edges(el)[1] - width)) } }
}

async function checkHoverActions({ page, width }, tasks, theme, dir) {
  if (width < 768) {
    assert.equal(await tasks.locator('.task-hover-actions').count(), 0)
    return
  }
  for (const [title, id] of [['Review navigation', 't-review'], ['Check contrast', 't-contrast']]) {
    const row = tasks.locator('.task-item-wrapper').filter({ hasText: title })
    const bar = row.locator('.task-hover-actions')
    await row.locator('.task-title').hover()
    await bar.waitFor()
    const [rowBox, barBox, metaBox] = await Promise.all([row, bar, row.locator('.task-actions')].map(el => el.boundingBox()))
    const middle = rowBox.y + rowBox.height / 2
    const barRight = barBox.x + barBox.width
    assert.ok(Math.abs(barBox.y + barBox.height / 2 - middle) <= 1, `${title} 操作栏应居中于本行`)
    assert.ok(barBox.x >= 0 && barRight <= width, '两个按钮应完整可见')
    if (width >= 1280) assert.ok(barRight <= rowBox.x + 1, '宽屏操作栏应在行外左侧')
    else assert.ok(barBox.x >= metaBox.x + metaBox.width && barRight <= rowBox.x + rowBox.width, '窄屏操作栏应在负责人右侧')

    await page.mouse.move(width >= 1280 ? rowBox.x + 2 : barBox.x - 2, middle)
    const buttons = await bar.locator('.hover-action-btn').all()
    assert.equal(buttons.length, 2)
    for (const button of buttons) {
      const box = await button.boundingBox()
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 12 })
      assert.ok(await button.evaluate(el => el.matches(':hover')), `${title} 按钮应能从行内移入`)
    }
    if (width === 800 || width === 1920) {
      if (id === 't-contrast') await page.screenshot({ path: path.join(dir, `${theme}-${width}-row-hover.png`), animations: 'disabled' })
      await bar.locator('.uniui-trash').click()
      const modal = page.locator('uni-modal')
      await modal.getByText(`确定要删除任务"${title}"吗？此操作不可恢复。`, { exact: true }).waitFor()
      await modal.getByText('取消', { exact: true }).click()
      await row.hover()
      await bar.locator('.uniui-compose').click()
      await page.waitForURL(url => url.pathname === '/pages/opendb-task/edit' && url.searchParams.get('id') === id)
      await page.locator('.form-page').getByText('返回', { exact: true }).click()
      await row.waitFor()
    }
    await page.mouse.move(1, 1)
    await bar.waitFor({ state: 'hidden' })
  }
}

async function visit(session, theme, before, dir, states) {
  const { page, ctx, go, width } = session
  await ctx.addInitScript(theme => localStorage.setItem('uni-task-theme', theme), theme)
  await page.clock.install({ time: new Date('2026-11-30T02:00:00Z') })
  await go('projects')
  const root = page.locator((before ? '.container' : '.workspace-list-page') + ':visible')
  const projects = root.filter({ has: page.locator('.archived-link') })
  const tasks = root.filter({ has: page.locator('.task-list-container') })
  const orchid = projects.locator('.uni-list-item').filter({ hasText: 'Orchid Studio' })
  const take = async (name, target) => {
    await page.mouse.move(1, page.viewportSize().height - 2)
    await settle(page)
    states[name] = await target.evaluate(measure, { projects: target === projects, before, taskHeader })
    await page.screenshot({ path: path.join(dir, `${theme}-${width}-${name}.png`), animations: 'disabled' })
    assert.equal(states[name].width, page.viewportSize().width, `${name} 实测视口宽度`)
  }
  const sizes = async (name, target) => {
    await take(name, target)
    if (width !== 1440) return
    if (target === tasks && !before) {
      await target.locator('.priority-tag').first().click()
      await target.locator('.priority-dropdown').waitFor()
    }
    for (const w of [799, 390, 800, 1440]) {
      await page.setViewportSize({ width: w, height: w === 390 ? 844 : 900 })
      if (target === tasks) {
        // 给 resize 处理留出渲染时间，超时仍采集旧布局，以便定位失效的断点。
        const responsive = target.locator(w >= 800 ? '.pc-page-header' : '.mobile-task-header')
        const row = target.locator(w >= 768 ? '.priority-tag' : '.task-item-mobile').first()
        await Promise.all([responsive, row].map(el => el.waitFor({ timeout: 1200 }).catch(e => { if (e.name !== 'TimeoutError') throw e })))
        if (w === 390 && !before) await target.locator('.dropdown-backdrop').waitFor({ state: 'hidden' })
      }
      await take(`${name}-resize-${w}`, target)
    }
  }

  await orchid.waitFor()
  const documentHandle = await page.evaluateHandle(() => document)
  await sizes('projects', projects)
  await orchid.click()
  await page.waitForURL(url => url.pathname === '/pages/opendb-task/list' && url.searchParams.get('id') === 'p-one' && url.searchParams.get('name') === 'Orchid Studio')
  const groupedRow = tasks.getByText('Prepare icon sheet', { exact: true })
  await groupedRow.waitFor()
  await sizes('tasks', tasks)
  if (!before) await checkHoverActions(session, tasks, theme, dir)
  await tasks.locator('.filter-trigger:visible, .mobile-filter-btn:visible').click()
  const popup = tasks.locator('.filter-popup')
  await popup.waitFor()
  await page.waitForFunction(el => {
    for (; el; el = el.parentElement) if (getComputedStyle(el).opacity !== '1') return false
    return true
  }, await popup.elementHandle())
  await take('filter', tasks)
  await popup.locator('.filter-popup__btn--confirm').click()
  await popup.waitFor({ state: 'hidden' })
  const group = tasks.getByText('Design QA', { exact: true })
  await group.click()
  await groupedRow.waitFor({ state: 'hidden' })
  await take('collapsed', tasks)
  await group.click()
  await groupedRow.waitFor()
  await tasks.locator('.pc-back-btn:visible, .custom-navbar .navbar-left:visible').click()
  await page.waitForURL('**/pages/opendb-projects/list')
  await orchid.waitFor()
  await take('back', projects)
  assert.ok(await page.evaluate(original => document === original, documentHandle), '往返时文档被重新加载')
  assert.deepEqual(await page.evaluate(() => globalThis.__visualCalls), [], '夹具发生意外操作')
}

function checkLayout(s, project, cold, theme, name) {
  const errors = []
  const check = (ok, message) => { if (!ok) errors.push(message) }
  const wide = s.width >= 800, isTask = s.page === 'tasks', column = project.cards[0]
  check(s.primary.toLowerCase() === (theme === 'blue' ? '#3478d4' : '#42b983'), '主题主色')
  check(Object.values(s.overflow).every(n => n <= 1), '横向溢出')
  check(sameEdges(s.root, project.root) && Math.abs(s.root[0] + s.root[1] - s.width) <= 1, '外容器边界或居中')
  check(s.cards.length === 2 && s.cards.every(box => sameEdges(box, column)) && sameEdges(s.footer, column), '卡片/分组/底部入口与项目列边界')
  check(s.links.length === (isTask ? 2 : 1) && sameEdges([s.links[0]?.[0], s.links.at(-1)?.[1]], s.footer), '底部可点击入口边界')
  check(['root', 'header', 'toolbar', 'content', 'footer'].every(k => sameEdges(s[k], cold[k])), '边界与同宽默认皮肤初次进入不一致')
  if (wide || !isTask) {
    check(s.gradient?.includes('linear-gradient(') && s.gradient.includes(colors[theme]), '页头主题渐变')
    const buttons = isTask ? ['pc-back-btn', 'add-task-btn', 'add-group-btn', 'filter-trigger'] : ['uni-button']
    check(buttons.every(k => s.controls[k]?.inHeader), '操作按钮与标题须在同一页头内')
  }
  if (wide) {
    check(sameEdges(s.header, column) && sameEdges(s.headerPadding, project.headerPadding) && Math.abs(s.headerInsetTop - project.headerInsetTop) <= 1, '桌面页头宽度或边距')
    check(s.gradient === project.gradient, '桌面两页渐变不同')
    check(s.title && s.subtitle && parseFloat(s.title[0]) > parseFloat(s.subtitle[0]) &&
      s.title.every((v, i) => v === project.title?.[i]) && s.subtitle.every((v, i) => v === project.subtitle?.[i]), '主副标题字号、字重或颜色层级')
  }
  if (isTask) {
    const rows = name === 'collapsed' ? 1 : 3
    check(s.desktop === wide && s.mobileBar === !wide && Boolean(s.fab) === !wide, '800px 页头/操作栏/FAB 断点')
    check(s.pcRows === (s.width >= 768 ? rows : 0) && s.mobileRows === (s.width < 768 ? rows : 0), '768px 任务行断点或分组可见行数')
    check(sameEdges(s.toolbar, column), '任务操作栏与项目列边界')
    if (name === 'filter') check(s.popup && s.popup[1] > s.popup[0], '筛选弹窗边界')
  }
  return errors
}

async function main() {
  const [parent, beforeDist] = process.argv.slice(2)
  const tmp = fs.realpathSync(os.tmpdir())
  const out = fs.realpathSync(parent || tmp)
  if (out !== tmp && !out.startsWith(tmp + path.sep)) throw Error('产物目录须位于系统临时目录')
  const dir = fs.mkdtempSync(path.join(out, beforeDist ? 'layout-before-' : 'layout-after-'))
  const dist = beforeDist ? fs.realpathSync(beforeDist) : build(path.resolve(__dirname, '../..'), dir, ['pages/opendb-task/edit']).dist
  const browser = await chromium.launch({ channel: 'chrome', executablePath: process.env.CHROME_PATH,
    args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'] })
  const report = { dist, chrome: browser.version(), before: !!beforeDist, tolerancePx: 1, cases: {} }
  try {
    for (const width of widths) {
      await Promise.all(Object.keys(colors).map(async theme => {
        const session = await openSession(browser, dist, width)
        const row = report.cases[`${width}-${theme}`] = { states: {}, errors: [] }
        try { await visit(session, theme, !!beforeDist, dir, row.states) }
        catch (e) {
          row.errors.push(e.message)
          await session.page.screenshot({ path: path.join(dir, `${theme}-${width}-error.png`) }).catch(() => {})
        } finally { row.traffic = session.traffic(); await session.ctx.close() }
      }))
    }
  } finally { await browser.close() }
  for (const [key, row] of Object.entries(report.cases)) {
    const theme = key.split('-')[1]
    row.errors.push(...row.traffic.faults)
    for (const [name, s] of Object.entries(row.states)) {
      const project = report.cases[`${s.width}-${theme}`]?.states.projects
      const cold = report.cases[`${s.width}-default`]?.states[s.page]
      if (!project || !cold) { row.errors.push(`${name} 缺少同宽初次进入的对照`); continue }
      const errors = checkLayout(s, project, cold, theme, name)
      if (errors.length) row.errors.push(`${name} ${errors.join('，')}`)
    }
  }
  fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report, null, 2))
  const failures = Object.values(report.cases).filter(row => row.errors.length).length
  console.log(`${widths.length * 2} 组，${failures} 组失败。报告 ${dir}/report.json`)
  if (failures) process.exitCode = 1
}

main().catch(e => { console.error(e); process.exitCode = 1 })
