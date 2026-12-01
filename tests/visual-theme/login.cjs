const assert = require('node:assert/strict')
const path = require('node:path')
const { chromium } = require('playwright')

const origin = new URL(process.argv[2]).origin
const screenshotDir = process.argv[3]
const loginPath = '/uni_modules/uni-id-pages/pages/login/login-withpwd'

async function checkDesktop(page) {
  const fields = page.locator('.input-box .uni-easyinput__content')
  for (const field of await fields.all()) {
    const dimensions = await field.evaluate(el => {
      const input = el.querySelector('.uni-easyinput__content-input')
      return {
        height: el.clientHeight, inputHeight: input.clientHeight,
        background: getComputedStyle(el).backgroundColor, innerBackground: getComputedStyle(input).backgroundColor
      }
    })
    assert.equal(dimensions.inputHeight, dimensions.height, '输入控件应填满整行的可点击区域')
    assert.ok(['rgba(0, 0, 0, 0)', dimensions.background].includes(dimensions.innerBackground), '输入框中间出现了异色条带')
  }

  const actions = await page.locator('.fab-login-box').boundingBox()
  const button = await page.locator('.uni-content .uni-btn').boundingBox()
  const card = await page.locator('.uni-content').boundingBox()
  assert.ok(Math.abs(actions.x + actions.width / 2 - (button.x + button.width / 2)) < 1, '快捷登录区域应与表单水平居中对齐')
  assert.ok(actions.y >= button.y + button.height && actions.y + actions.height <= card.y + card.height, '快捷登录方式应排在按钮下方并位于卡片内')
}

async function run() {
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    for (const width of [1440, 690, 689, 390]) {
      for (const [theme, color] of [['default', 'rgb(66, 185, 131)'], ['blue', 'rgb(52, 120, 212)']]) {
        const context = await browser.newContext({ viewport: { width, height: 900 }, locale: 'zh-CN', serviceWorkers: 'block' })
        try {
          await context.addInitScript(name => localStorage.setItem('uni-task-theme', name), theme)
          await context.route('**/*', route => new URL(route.request().url()).origin === origin && route.request().method() === 'GET'
            ? route.continue() : route.abort())
          const page = await context.newPage()
          const errors = []
          page.on('pageerror', error => errors.push(error.message))
          await page.goto(origin + (theme === 'default' ? '/' : loginPath))
          await page.waitForURL(url => url.pathname === loginPath)
          await page.getByText('短信验证码', { exact: true }).waitFor()
          const inputs = page.locator('.input-box input')
          assert.equal(await inputs.count(), 2)
          assert.equal(await page.locator('.uni-btn').evaluate(el => getComputedStyle(el).backgroundColor), color)
          if (width >= 690) await checkDesktop(page)
          if (screenshotDir) {
            await page.screenshot({ path: path.join(screenshotDir, `login-${width}-${theme}.png`), animations: 'disabled' })
          }
          for (const [index, text] of ['demo', 'demo-password'].entries()) {
            const input = inputs.nth(index)
            if (width >= 690) {
              await page.locator('.input-box').nth(index).click({ position: { x: 20, y: 2 } })
              assert.ok(await input.evaluate(el => el === document.activeElement), '点击输入行上沿应使输入框获得焦点')
            }
            await input.fill(text)
            assert.equal(await input.inputValue(), text)
            await page.waitForFunction(color => {
              const field = document.activeElement.closest('.uni-easyinput__content')
              return field && getComputedStyle(field).borderBottomColor === color
            }, color)
          }
          await page.getByText('短信验证码', { exact: true }).click()
          await page.locator('.phone-box input').waitFor()
          await page.getByText('账号登录', { exact: true }).waitFor()
          if (width >= 690) await checkDesktop(page)
          assert.deepEqual(errors, [])
          console.log(`${width}px ${theme} 账号与短信登录布局、输入和主题色通过`)
        } finally { await context.close() }
      }
    }
  } finally { await browser.close() }
}

run().catch(error => { console.error(error); process.exitCode = 1 })
