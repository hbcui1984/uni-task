const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { chromium } = require('playwright')
const build = require('./build.cjs')
const { openSession, routes, settle } = require('./browser.cjs')

const logs = ['第一页动态', '第二页动态', '旧筛选动态', '筛选后的动态']
  .map((text, index) => ({ _id: `log-${index}`, action_detail: text, create_time: 1786089600000 }))
const success = (entry, total) => ({ response: { code: 0, data: { list: [entry], total, has_projects: true } } })

async function verify(browser, dist, width, logPages, run) {
  const { page, ctx, go, faults } = await openSession(browser, dist, width, width < 768, { logPages })
  try {
    await ctx.addInitScript(() => {
      localStorage.setItem('uni-id-pages-userInfo', JSON.stringify({ type: 'object', data: { _id: 'u-a' } }))
    })
    await go('activity')
    await run(page)
    assert.deepEqual(faults, [])
  } finally {
    await ctx.close()
  }
}

async function main() {
  const parent = fs.realpathSync(process.argv[2] || os.tmpdir())
  const temp = fs.realpathSync(os.tmpdir())
  assert.ok(parent === temp || parent.startsWith(temp + path.sep), '产物目录须在系统临时目录内')
  const dir = fs.mkdtempSync(path.join(parent, 'log-pagination-'))
  const { dist } = build(path.resolve(__dirname, '..', '..'), dir)
  routes.activity = '/pages/task-logs/task-logs'
  const browser = await chromium.launch({ channel: 'chrome', executablePath: process.env.CHROME_PATH,
    args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'] })
  try {
    for (const width of [390, 1440]) {
      await verify(browser, dist, width, [{ response: { code: -1 } }, success(logs[0], 2), { reject: true }, success(logs[1], 2)], async page => {
        const retry = page.getByText('加载失败，点击重试', { exact: true })
        await retry.click()
        await page.getByText(logs[0].action_detail).waitFor()
        await page.getByText('上拉加载更多', { exact: true }).click()
        await retry.waitFor()
        assert.ok(await page.getByText(logs[0].action_detail).isVisible(), '加载下一页失败应保留已加载的动态')
        await retry.click()
        await page.getByText('没有更多数据了', { exact: true }).waitFor()
        assert.deepEqual(await page.locator('.log-detail').allTextContents(), logs.slice(0, 2).map(entry => entry.action_detail))
        assert.deepEqual(await page.evaluate(() => __visualCalls.map(call => call.page)), [1, 1, 2, 2])
      })

      await verify(browser, dist, width, [success(logs[0], 2), { ...success(logs[2], 2), hold: true }, success(logs[3], 1)], async page => {
        await page.getByText('上拉加载更多', { exact: true }).click()
        await page.waitForFunction(() => typeof globalThis.__visualReleaseLogs === 'function')
        await page.getByText('全部项目', { exact: true }).click()
        await page.getByText('Orchid Studio', { exact: true }).click()
        await page.getByText(logs[3].action_detail, { exact: true }).waitFor()
        await page.evaluate(() => globalThis.__visualReleaseLogs())
        await settle(page)
        assert.deepEqual(await page.locator('.log-detail').allTextContents(), [logs[3].action_detail])
        assert.deepEqual(await page.evaluate(() => __visualCalls), [
          { page: 1, projectId: '' }, { page: 2, projectId: '' }, { page: 1, projectId: 'p-one' }
        ])
      })
      console.log(`${width}px 动态页重试和筛选竞态通过`)
    }
  } finally {
    await browser.close()
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
