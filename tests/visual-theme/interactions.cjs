const assert = require('node:assert/strict')
const path = require('node:path')
const { listHeaders } = require('./browser.cjs')

const blue = 'rgb(52, 120, 212)'
const priorities = [
  ['较低', 'rgb(107, 114, 128)', 'rgb(243, 244, 246)'],
  ['普通', 'rgb(59, 130, 246)', 'rgb(239, 246, 255)'],
  ['较高', 'rgb(217, 119, 6)', 'rgb(254, 243, 199)'],
  ['最高', 'rgb(220, 38, 38)', 'rgb(254, 226, 226)']
]

async function switchAndReturn(session, theme, dir) {
  const { page, go, width } = session
  await go('center')
  const header = page.locator('.center .user-info:visible')
  await header.waitFor()
  const original = await header.elementHandle()
  const documentHandle = await page.evaluateHandle(() => document)
  const gradient = () => header.evaluate(el => getComputedStyle(el).backgroundImage)
  const before = await gradient()
  await page.getByText('账号设置', { exact: true }).click()
  await page.locator('.theme-toggle:visible').click()
  await page.waitForFunction(value => localStorage.getItem('uni-task-theme') === value, theme)
  await page.goBack()
  await page.waitForURL('**/pages/ucenter/ucenter')
  await header.waitFor()
  const after = await gradient()
  const sameDocument = await page.evaluate(original => original === document, documentHandle)
  const sameHeader = await header.evaluate((el, original) => el === original, original)
  await page.screenshot({ path: path.join(dir, `${width}-back-${theme}.png`), animations: 'disabled' })
  await Promise.all([documentHandle.dispose(), original.dispose()])
  const green = 'rgb(66, 185, 131)'
  return { before, after, sameDocument, sameHeader, theme,
    pass: sameDocument && sameHeader && before.includes(theme === 'blue' ? green : blue) && after.includes(theme === 'blue' ? blue : green) }
}

async function scenarios(session, shot) {
  const { page, width, height, go, observations } = session
  const one = css => page.locator(css).first()
  const neutral = () => page.mouse.move(2, height - 2)
  const wide = width >= 800
  const calls = () => page.evaluate(() => globalThis.__visualCalls)

  async function hold(selector, name, extras = []) {
    const button = one(selector)
    await button.scrollIntoViewIfNeeded()
    const touch = wide ? null : await session.ctx.newCDPSession(page)
    try {
      if (touch) {
        const box = await button.boundingBox()
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] })
      } else {
        await button.hover()
        await page.mouse.down()
      }
      await one(selector + '.button-hover').waitFor()
      if (!touch) assert.ok(await button.evaluate(el => el.matches(':active')))
      await shot(name, [selector + '.button-hover', ...extras])
    } finally {
      if (touch) {
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        await touch.detach()
      } else await page.mouse.up()
    }
  }

  async function emptySubmit(table) {
    const message = page.locator('uni-modal .uni-modal__bd:visible, uni-toast .uni-simple-toast__text:visible, .uni-forms-item__error-msg:visible').first()
    await message.waitFor()
    const attempts = (await calls()).filter(call => call.method === 'add')
    const text = await message.innerText()
    if (attempts.length) {
      assert.equal(attempts.length, 1)
      assert.equal(attempts[0].table, table)
      assert.equal(attempts[0].value[table === 'opendb-projects' ? 'name' : 'title'] || '', '')
      assert.match(text, /离线夹具已拒绝创建/)
    }
    observations[table] = { message: text, blockedInFixture: attempts.length, attempted: attempts[0]?.value }
    const ok = page.locator('uni-modal .uni-modal__btn_primary:visible')
    if (await ok.isVisible()) await ok.click()
  }

  await go('projects')
  await page.getByText('Paper Atlas', { exact: true }).waitFor()
  const headers = await listHeaders(session)
  await one(`${headers.project} .uni-button`).click()
  await page.waitForURL('**/pages/opendb-projects/add')
  const projectField = '.uni-container .uni-easyinput__content'
  const projectButton = '.uni-button-group .uni-button'
  const projectInput = one(projectField + ' input')
  await projectInput.waitFor()
  await neutral()
  await shot('project-form', ['.uni-container', projectField, projectButton])
  observations.projectGradient = await projectInput.evaluate(input => {
    const layers = []
    for (let el = input.parentElement; el; el = el.parentElement) {
      const background = getComputedStyle(el).backgroundImage
      if (background.includes('gradient')) layers.push({ element: el.tagName, className: el.className, y: el.getBoundingClientRect().y, background })
    }
    return layers
  })
  assert.equal(await projectInput.inputValue(), '')
  await hold(projectButton, 'project-submit-held')
  await emptySubmit('opendb-projects')
  await projectInput.fill('Offline project')
  assert.equal(await projectInput.inputValue(), 'Offline project')
  await neutral()
  await shot('project-focus-text', [projectField, projectField + ' input:focus', projectField + ' .content-clear-icon'])

  await go('tasks')
  await page.getByText('Review navigation', { exact: true }).waitFor()
  const filter = one(wide ? '.filter-trigger' : '.mobile-filter-btn')
  await filter.click({ position: { x: 5, y: 5 } })
  const filterPopup = one('.filter-popup')
  await filterPopup.locator('.uni-select__input-box').nth(1).click()
  await filterPopup.locator('.uni-select__selector-item').getByText('较低', { exact: true }).click()
  await filterPopup.locator('.filter-popup__btn--confirm').click()
  await filterPopup.waitFor({ state: 'hidden' })
  // 默认夹具只有优先级 1、2、3，选择 0 后应得到空列表。
  await page.waitForFunction(() => document.querySelector('.task-list-container') && !document.querySelector('.task-item-wrapper'))
  await filter.click({ position: { x: 5, y: 5 } })
  await filterPopup.locator('.filter-popup__btn--reset').click()
  await filterPopup.waitFor({ state: 'hidden' })
  await page.getByText('Review navigation', { exact: true }).waitFor()

  const fab = '.mobile-fab .uni-fab__circle'
  const sheetItem = '.uni-actionsheet__cell'
  async function openFab() {
    const button = one(fab)
    const item = page.locator(sheetItem).filter({ hasText: '添加任务' })
    await button.tap()
    const centerTouch = await item.waitFor({ timeout: 1200 }).then(() => true, () => false)
    // 图标和按钮外缘是两个命中区域，保留中心触摸结果，再独立验证外缘点击。
    if (!centerTouch) await button.click({ position: { x: 10, y: 10 } })
    await item.waitFor()
    observations.fab ||= []
    observations.fab.push({ centerTouch, openedBy: centerTouch ? 'touch-center' : 'mouse-padding' })
  }
  if (wide) {
    await hold('.add-task-btn', 'toolbar-add-held', ['.add-task-btn .uni-icons'])
  } else {
    await openFab()
    await neutral()
    await shot('fab-actions', [fab, sheetItem])
    await page.locator(sheetItem).filter({ hasText: '添加任务' }).click()
  }
  await page.waitForURL(url => url.pathname.endsWith('/opendb-task/add') && url.searchParams.get('project_id') === 'p-one')
  const taskField = '.task-add-page .uni-easyinput__content'
  const taskInput = one(taskField + ' input')
  await taskInput.waitFor()
  await neutral()
  const labels = ['person', 'calendar', 'flag'].map(icon => `.setting-label-inline .uniui-${icon}`)
  await shot('task-form', ['.task-add-page .card-header .uni-icons', taskField, '.textarea-input', ...labels, '.submit-btn'])
  assert.equal(await taskInput.inputValue(), '')
  await one('.submit-btn').click()
  await emptySubmit('opendb-task')
  await taskInput.fill('Offline task')
  assert.equal(await taskInput.inputValue(), 'Offline task')
  await neutral()
  await shot('task-focus-text', [taskField, taskField + ' input:focus', taskField + ' .content-clear-icon'])
  await one('.cancel-btn').click()
  await page.getByText('Review navigation', { exact: true }).waitFor()

  if (wide) await one('.add-group-btn').click()
  else {
    await openFab()
    await page.locator(sheetItem).filter({ hasText: '添加分组' }).click()
  }
  const group = page.locator('.group-popup:visible')
  await group.getByText('确定', { exact: true }).click()
  const toast = 'uni-toast .uni-simple-toast__text'
  await page.locator(toast).filter({ hasText: '请输入分组名称' }).waitFor()
  await shot('group-validation', [toast, '.group-popup:visible .uni-easyinput__content'])
  assert.ok(!(await calls()).some(call => call.table === 'task-group'))
  await group.getByText('取消', { exact: true }).click()
  await group.waitFor({ state: 'hidden' })
  const row = page.locator('.task-item-wrapper').filter({ hasText: 'Review navigation' })
  const checkbox = row.locator('.uni-checkbox-input')
  if (wide) await checkbox.click()
  else await checkbox.tap()
  await row.waitFor({ state: 'detached' })
  assert.equal(await page.locator('.task-item-wrapper').count(), 2)
  observations.checkbox = (await calls()).filter(call => call.method === 'changeState')
  assert.deepEqual(observations.checkbox, [{ method: 'changeState', id: 't-review', status: 2 }])

  await go('detail')
  await page.getByText('Review complete', { exact: true }).waitFor()
  await one('.priority-selector').click()
  await neutral()
  const badges = priorities.map((_, i) => `.priority-dropdown .priority-badge.priority-${i}`)
  const colors = await shot('priority-colors', badges)
  observations.priority = []
  for (const [i, selector] of badges.entries()) {
    const actual = [await one(selector).innerText(), colors[selector].color, colors[selector].backgroundColor]
    observations.priority.push({ actual, expected: priorities[i], pass: actual.every((v, j) => v === priorities[i][j]) })
  }
}

module.exports = { scenarios, switchAndReturn, blue }
