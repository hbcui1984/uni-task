const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { isDeepStrictEqual } = require('node:util')
const { chromium } = require('playwright')
const build = require('./build.cjs')
const { openSession, settle } = require('./browser.cjs')

const photo = '/static/tabbar/grid_active_blue.png'
const photoId = 'cloud://fixture/member-photo.png'
const names = { long: 'Alexandra Evergreen', short: 'Bo', han: '欧阳若溪', lower: 'mira', photo: 'Iris', none: '未分配' }
const keys = Object.keys(names)
const people = keys.filter(k => k !== 'none').map(_id => ({ _id, nickname: names[_id], ...(_id === 'photo' && { avatar_file: { url: photoId } }) }))
const days = { long: '2027-04-07', short: '2027-04-09', han: '2027-04-12', lower: '2027-04-15', photo: '2027-04-20', none: null }
const childTitle = k => k === 'lower' ? '核对移动端帮助中心目录和 ReleaseCandidateDocumentationPreview 的显示' : `子任务 ${k}`
const tasks = keys.flatMap(k => {
  const assignee = k === 'none' ? null : k
  return [{ _id: k === 'long' ? 't-review' : `t-${k}`, title: `主任务 ${k}`, assignee, deadline: Date.parse('2027-05-01') },
    { _id: `s-${k}`, parent_id: 't-review', title: childTitle(k), assignee, deadline: days[k] && Date.parse(days[k]) }]
}).concat({ _id: 's-done', parent_id: 't-review', title: '已完成校对', status: 2, assignee: 'short', completion_uid: 'han', completion_date: Date.parse('2026-11-29') })

function measure(rows) {
  const rect = el => el?.getBoundingClientRect()
  const shape = el => {
    if (!el) return null
    const { width, height } = rect(el), radius = getComputedStyle(el).borderTopLeftRadius
    const px = parseFloat(radius) * (radius.endsWith('%') ? width / 100 : 1)
    return { width, height, color: getComputedStyle(el).backgroundColor, round: width > 0 && Math.abs(width - height) <= 1 && px >= width / 2 - 1 }
  }
  return Object.fromEntries(rows.map(row => {
    const title = row.querySelector('.subtask-title, .task-title')
    const owner = row.querySelector('.assignee') || row.querySelector('.subtask-assignee')
    const avatar = owner?.querySelector('.assignee-avatar-small'), img = avatar?.querySelector('img')
    const date = row.querySelector('.subtask-deadline'), d = rect(date)
    const boxes = [row, date, owner, row.querySelector('.subtask-actions')].filter(Boolean).map(rect)
    return [title.innerText.trim(), { shared: !!row.querySelector('.assignee'), trigger: shape(owner), avatar: shape(avatar),
      text: owner?.innerText.trim(), label: owner?.getAttribute('title'), person: !!owner?.querySelector('.uniui-person'),
      image: img?.naturalWidth > 0 ? new URL(img.currentSrc).pathname : null,
      date: date?.querySelector('uni-text')?.innerText.trim(), edges: d && [d.left, d.right],
      completed: title.matches('.task-completed'), completion: row.querySelector('.subtask-completion')?.innerText,
      overflow: Math.max(0, ...boxes.map(b => Math.max(-b.left, b.right - document.documentElement.clientWidth))) }]
  }))
}

async function exercise(session, row, dir, reference, theme) {
  const { page, go, width } = session
  const mobile = width < 768
  const press = el => mobile ? el.tap() : el.click()
  const shot = name => page.screenshot({ path: path.join(dir, `${theme}-${width}-${name}.png`), animations: 'disabled' })
  const check = (ok, message) => { if (!ok) row.errors.push(message) }
  const checkBadge = (badge, k, label, ref) => {
    check(badge?.shared && badge.trigger?.round && badge.trigger.width === 36, `${label} 负责人按钮须为 36px 圆形控件`)
    if (!badge) return
    check(badge.label === names[k], `${label} 悬停应显示完整姓名`)
    if (ref) check(isDeepStrictEqual(badge.trigger, ref.trigger) && isDeepStrictEqual(badge.avatar, ref.avatar), `${label} 尺寸与主列表不同`)
    if (k === 'none') check(badge.person && !badge.avatar && !badge.text, `${label} 未分配应显示 person`)
    else if (k === 'photo') check(badge.avatar?.round && badge.image === photo && !badge.text, `${label} 应显示已加载的本地头像`)
    else check(badge.avatar?.round && badge.text === names[k][0] && !badge.image, `${label} 应只显示 ${names[k][0]}`)
  }
  await go('tasks')
  const parent = page.getByText('主任务 long', { exact: true })
  await parent.waitFor()
  await settle(page)
  row.list = await page.locator('.task-item-wrapper').evaluateAll(measure)
  row.mobileTaskItem = await page.locator('.task-item-mobile').first().isVisible()
  if (!row.mobileTaskItem || await page.locator('.task-item-mobile .assignee').count()) {
    for (const k of keys) checkBadge(row.list[`主任务 ${k}`], k, `主任务 ${k}`)
  }
  await shot('list')
  await press(parent)
  await page.waitForURL(url => url.pathname.endsWith('/opendb-task/detail') && url.searchParams.get('id') === 't-review')
  const item = k => page.locator('.subtask-item').filter({ has: page.getByText(childTitle(k), { exact: true }) })
  const all = page.locator('.subtask-item')
  const expectedDays = { ...days }
  const snapshot = async (name, assignee = 'long') => {
    await page.mouse.move(1, 1)
    await settle(page)
    const states = row.states[name] = await all.evaluateAll(measure)
    const dates = []
    for (const k of keys) {
      const badge = states[childTitle(k)], person = k === 'long' ? assignee : k
      checkBadge(badge, person, `${name} 子任务 ${k}`, (reference || row.list)[`主任务 ${person}`])
      check(badge?.date === (expectedDays[k] || '设置日期'), `${name} 子任务 ${k} 日期`)
      if (badge?.edges) {
        dates.push(badge.edges)
        const initial = row.states.initial[childTitle(k)]?.edges
        check(initial && badge.edges.every((x, i) => Math.abs(x - initial[i]) <= 1), `${name} 子任务 ${k} 日期列位置变化`)
      }
    }
    for (const edge of [0, 1]) {
      const values = dates.map(pair => pair[edge])
      check(values.length === keys.length && Math.max(...values) - Math.min(...values) <= 1, `${name} 日期列${edge ? '右' : '左'}边界未对齐`)
    }
    const done = states['已完成校对']
    check(done?.completed && done.completion?.includes(names.han) && !done.trigger && !done.edges, `${name} 已完成行的完成信息或编辑控件异常`)
    check(Object.values(states).every(s => s.overflow <= 1), `${name} 子任务控件超出视口`)
  }
  await item('none').waitFor()
  await item('han').scrollIntoViewIfNeeded()
  await snapshot('initial')
  await shot('initial')

  const menu = page.locator('.subtask-assignee-dropdown:visible')
  const target = item('long')
  for (const [current, next] of [['long', 'photo'], ['photo', 'none'], ['none', 'han']]) {
    const trigger = target.locator('.assignee')
    await press(await trigger.count() ? trigger : target.locator('.subtask-assignee'))
    await menu.waitFor()
    const options = menu.locator('.assignee-option-name')
    const entries = await options.evaluateAll(items => items.map(el => {
      const popup = el.closest('.subtask-assignee-dropdown').getBoundingClientRect()
      const label = el.getBoundingClientRect()
      const range = document.createRange()
      range.selectNodeContents(el)
      const fits = [...range.getClientRects()].every(r => r.left >= Math.max(0, popup.left, label.left) - 1 && r.right <= Math.min(innerWidth, popup.right, label.right) + 1)
      return { name: el.innerText.trim(), fits, selected: !!el.closest('.assignee-option--selected') }
    }))
    row.menus.push(entries)
    check(isDeepStrictEqual(entries.map(e => e.name).sort(), Object.values(names).sort()) && entries.every(e => e.fits), '下拉应完整显示所有姓名')
    check(isDeepStrictEqual(entries.filter(e => e.selected).map(e => e.name), [names[current]]), '下拉当前负责人')
    if (current === 'long') await shot('menu')
    await press(options.getByText(names[next], { exact: true }))
    await menu.waitFor({ state: 'hidden' })
    await snapshot(`to-${next}`, next)
  }
  for (const [k, value] of [['long', '2027-04-08'], ['han', '2027-04-13']]) {
    const picker = item(k).locator('uni-picker')
    await press(picker)
    const native = picker.locator('input[type=date]')
    if (await native.count()) await native.fill(value)
    else {
      const panel = page.locator('.uni-picker-toggle:visible')
      await press(panel.getByText(`${value.slice(-2)}日`, { exact: true }))
      await press(panel.locator('.uni-picker-action-confirm'))
    }
    expectedDays[k] = value
    await snapshot(`date-${k}`, 'han')
    const dialog = page.locator('uni-modal:visible')
    if (await dialog.isVisible()) {
      row.errors.push(`${k} ${await dialog.locator('.uni-modal__bd').innerText()}`)
      await press(dialog.locator('.uni-modal__btn_primary'))
    }
  }
  await shot('dates')
  check(await page.locator('.assignee-selector .assignee-name').innerText() === names.long &&
    await page.locator('.deadline-picker .deadline-text').innerText() === '2027-05-01', '父任务负责人或日期被改动')

  const cancelHint = width >= 800 ? 'Esc取消' : '点击空白处取消'
  await press(target.locator('.subtask-actions .uniui-compose'))
  await page.locator('.subtask-edit-form input').fill('')
  await page.getByText(`输入标题，回车保存，${cancelHint}`, { exact: true }).waitFor()
  const subtaskCard = page.locator('.card').filter({ has: page.getByText('子任务', { exact: true }) })
  await press(subtaskCard.locator('.card-header-action'))
  await page.getByText(`输入标题，回车创建，${cancelHint}`, { exact: true }).waitFor()
}

async function main() {
  const [out, frozenDist] = process.argv.slice(2)
  if (!out || !fs.realpathSync(out).startsWith(fs.realpathSync(os.tmpdir()) + path.sep)) throw Error('用法：subtask-assignee.cjs <临时目录> [修前离线 dist]')
  const dir = fs.mkdtempSync(path.join(out, frozenDist ? 'before-' : 'after-'))
  const dist = frozenDist ? fs.realpathSync(frozenDist) : build(path.resolve(__dirname, '../..'), dir).dist
  const browser = await chromium.launch({ channel: 'chrome', executablePath: process.env.CHROME_PATH,
    args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'] })
  const report = { dist, chrome: browser.version(), cases: {} }
  try {
    async function checkWidth(width, theme) {
      const session = await openSession(browser, dist, width, width < 768, { people, tasks, fileURLs: { [photoId]: photo } })
      await session.ctx.addInitScript(name => localStorage.setItem('uni-task-theme', name), theme)
      const row = report.cases[`${theme}-${width}`] = { states: {}, menus: [], errors: [] }
      try { await exercise(session, row, dir, report.cases[`${theme}-1440`].list, theme) }
      catch (e) { row.errors.push(e.message); await session.page.screenshot({ path: path.join(dir, `${theme}-${width}-error.png`) }) }
      finally {
        row.writes = await session.page.evaluate(() => globalThis.__visualCalls)
        const expected = [['s-long', { assignee: 'photo' }], ['s-long', { assignee: '' }], ['s-long', { assignee: 'han' }],
          ['s-long', { deadline: '2027-04-08' }], ['s-han', { deadline: '2027-04-13' }]]
        const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' })
        const writes = structuredClone(row.writes)
        for (const { value } of writes) {
          if (Number.isFinite(value?.deadline)) value.deadline = day.format(value.deadline)
        }
        if (!isDeepStrictEqual(writes, expected.map(([id, value]) => ({ method: 'update', id, value })))) row.errors.push('写入的任务 ID、字段或值有误')
        row.traffic = session.traffic()
        row.errors.push(...row.traffic.faults)
        await session.ctx.close()
      }
    }
    for (const width of [1440, 768, 390, 320]) {
      await Promise.all(['default', 'blue'].map(theme => checkWidth(width, theme)))
    }
  } finally { await browser.close(); fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report, null, 2)) }
  const failures = Object.values(report.cases).filter(r => r.errors.length).length
  console.log(`4 个宽度、2 套主题，${failures} 组失败。报告 ${dir}/report.json`)
  if (failures) process.exitCode = 1
}

main().catch(e => { console.error(e); process.exitCode = 1 })
