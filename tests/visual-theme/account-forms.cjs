const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { chromium } = require('playwright')
const build = require('./build.cjs')
const { openSession, routes } = require('./browser.cjs')

const pages = {
  'register/register': 5, 'register/register-by-email': 6, 'register/register-admin': 4,
  'retrieve/retrieve': 5, 'retrieve/retrieve-by-email': 5,
  'userinfo/set-pwd/set-pwd': 4, 'userinfo/change_pwd/change_pwd': 3, 'userinfo/bind-mobile/bind-mobile': 3,
  'userinfo/realname-verify/realname-verify': 2, 'userinfo/userinfo': 1,
  'login/login-withpwd': 2, 'login/login-withoutpwd': 1, 'login/login-smscode': 2
}
const extraPages = Object.keys(pages).map(key => {
  const route = 'uni_modules/uni-id-pages/pages/' + key
  routes[key] = '/' + route
  return route
})
routes['login/login-withoutpwd'] += '?type=smsCode'
routes['login/login-smscode'] += '?phoneNumber=00000000000'

function measure(row) {
  const content = row.querySelector('.uni-easyinput__content') || row
  const host = row.querySelector('uni-input') || row
  const input = host.querySelector('input')
  const rect = row.getBoundingClientRect()
  const native = input.getBoundingClientRect()
  const style = getComputedStyle(content)
  const atCenter = el => {
    const b = el.getBoundingClientRect()
    return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))
  }
  const captcha = row.matches('.captcha')
  const image = captcha && row.parentElement.querySelector('.captcha-img')
  const action = image || row.closest('.box')?.querySelector('.short-code-btn')
  const clear = row.querySelector('.uniui-clear')
  const a = action?.getBoundingClientRect()
  return {
    label: row.querySelector('.uni-input-placeholder')?.textContent || input.placeholder,
    easy: content !== row, bordered: content.classList.contains('is-input-border'), active: input === document.activeElement,
    rowHeight: rect.height, contentHeight: content.clientHeight, hostHeight: host.clientHeight, inputHeight: input.clientHeight,
    background: style.backgroundColor, hostBackground: getComputedStyle(host).backgroundColor,
    border: ['Top', 'Right', 'Bottom', 'Left'].map(side => [style[`border${side}Width`], style[`border${side}Color`]]),
    shadow: style.boxShadow, nativeShadow: getComputedStyle(input).boxShadow, nativeOutline: getComputedStyle(input).outlineStyle,
    edge: { x: native.x + Math.min(20, native.width / 2), y: rect.top + 2 },
    action: a && { label: image ? '图形验证码' : action.textContent, hit: atCenter(action),
      centerOffset: a.y + a.height / 2 - rect.y - rect.height / 2,
      positioned: image ? a.right <= rect.left + 1 : a.left >= native.right - 1 && a.right <= row.closest('.box').getBoundingClientRect().right + 1 },
    imageLoaded: captcha ? !!image?.querySelector('img[src^="data:image/"]')?.naturalWidth : undefined,
    clearHit: clear ? atCenter(clear) : undefined
  }
}

async function sample(page, scope, count, name, color, dir, result) {
  const rows = scope.locator('.uni-easyinput:has(input), uni-input.captcha, uni-input.uni-dialog-input')
  const check = (ok, msg) => { if (!ok) result.errors.push(msg) }
  const shot = state => page.screenshot({ path: path.join(dir, `${name}-${state}.png`), animations: 'disabled', caret: 'hide' })
  await rows.first().waitFor()
  await page.waitForFunction(el => {
    for (; el; el = el.parentElement) if (getComputedStyle(el).opacity !== '1') return false
    return true
  }, await scope.elementHandle())
  await page.evaluate(async () => { document.activeElement.blur(); await document.fonts.ready })
  await shot('idle')
  check(await rows.count() === count, `应有 ${count} 个输入框`)
  result.layout = await scope.evaluate(el => {
    const box = el.getBoundingClientRect()
    const controls = el.querySelectorAll('.uni-easyinput, .captcha-box, .short-code-btn, .uni-btn, uni-button[type="primary"], .link-box, .fab-login-box, .uni-dialog-input, .button-box > *')
    return { centerOffset: box.left + box.width / 2 - innerWidth / 2,
      outside: [...controls].filter(control => {
        const b = control.getBoundingClientRect()
        return b.height && (b.top < box.top - 1 || b.bottom > box.bottom + 1 || b.left < box.left - 1 || b.right > box.right + 1)
      }).map(control => ({ control: control.className || control.tagName, bottomOverflow: control.getBoundingClientRect().bottom - box.bottom })) }
  })
  check(Math.abs(result.layout.centerOffset) < 1 && !result.layout.outside.length, '卡片居中或控件边界异常')
  for (const row of await rows.all()) {
    await page.evaluate(() => document.activeElement.blur())
    await row.scrollIntoViewIfNeeded()
    const before = await row.evaluate(measure)
    const input = row.locator('input')
    await page.mouse.click(before.edge.x, before.edge.y)
    const edgeFocus = await input.evaluate(el => el === document.activeElement)
    if (!edgeFocus) await input.click({ position: { x: 5, y: 12 } })
    // 图形码只输入两位，避免组件自动发送短信或邮件。
    await page.keyboard.insertText('12')
    await row.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(resolve))
      await Promise.allSettled(document.getAnimations().filter(a => Number.isFinite(a.effect.getComputedTiming().endTime)).map(a => a.finished))
    })
    const after = await row.evaluate(measure)
    result.fields.push({ before, edgeFocus, after })
    const field = (ok, msg) => check(ok, `${before.label}：${msg}`)
    field(!before.active && edgeFocus, '点击上沿未聚焦')
    field(after.active && await input.inputValue() === '12', '键盘输入失败')
    field([before, after].every(m => m.inputHeight === m.contentHeight && m.hostHeight === m.contentHeight), '输入高度未填满内容区')
    field([before, after].every(m => ['rgba(0, 0, 0, 0)', m.background].includes(m.hostBackground)), '内部出现异色条带')
    if (after.easy) {
      const bordered = name.endsWith('-realname-verify')
      field(after.bordered === bordered && after.border.every(([width, rgb], i) =>
        (bordered || i === 2) ? parseFloat(width) > 0 && rgb === color : width === '0px'), '焦点边框类型或主题色错误')
    }
    if (before.imageLoaded !== undefined || /(?:短信|邮箱)验证码/.test(before.label)) {
      field(after.action?.hit && after.action.positioned && Math.abs(after.action.centerOffset) <= 1, '验证码图片或获取按钮位置异常')
    }
    field(after.imageLoaded !== false, '验证码图片未加载')
    field(after.clearHit !== false, '清除图标中心被遮挡')
  }
  await shot('focus')
}

async function main() {
  const dir = fs.mkdtempSync(path.join(process.argv[2] || os.tmpdir(), 'account-regression-'))
  console.log(dir)
  const dist = process.argv[3] ? fs.realpathSync(process.argv[3]) : build(path.resolve(__dirname, '../..'), dir, extraPages).dist
  const browser = await chromium.launch({ channel: 'chrome', executablePath: process.env.CHROME_PATH,
    args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'] })
  const report = { dist, chrome: browser.version(), cases: {}, traffic: {} }
  try {
    await Promise.all([1440, 690].map(async width => {
      for (const [theme, color] of [['default', 'rgb(66, 185, 131)'], ['blue', 'rgb(52, 120, 212)']]) {
        const { page, ctx, go, traffic } = await openSession(browser, dist, width)
        const prefix = `${width}-${theme}`
        try {
          await ctx.addInitScript(theme => localStorage.setItem('uni-task-theme', theme), theme)
          for (const [key, count] of Object.entries(pages)) {
            let name = `${prefix}-${key.split('/').pop()}`
            let result = report.cases[name] = { fields: [], errors: [] }
            try {
              await go(key)
              const nickname = key === 'userinfo/userinfo'
              if (nickname) await page.getByText('昵称', { exact: true }).click()
              await sample(page, page.locator(nickname ? '.uni-popup-dialog' : '.uni-content'), count, name, color, dir, result)
              if (key === 'login/login-smscode') {
                name = `${prefix}-popup-captcha`
                result = report.cases[name] = { fields: [], errors: [] }
                await go(key)
                await page.locator('.uni-easyinput input').fill('246810')
                await page.locator('.uni-btn').click()
                await sample(page, page.locator('.popup-captcha'), 1, name, color, dir, result)
              }
              const calls = await page.evaluate(() => globalThis.__visualCalls.map(call => call.method))
              if (calls.join() !== (key === 'login/login-smscode' ? 'loginBySms' : '')) result.errors.push('意外的离线调用')
            } catch (e) { result.errors.push(e.message) }
          }
        } finally {
          report.traffic[prefix] = traffic()
          fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report, null, 2))
          await ctx.close()
        }
      }
    }))
  } finally { await browser.close() }
  const failures = Object.entries(report.cases).filter(([, r]) => r.errors.length)
  console.log(`${Object.keys(report.cases).length} 个场景，${failures.length} 个失败。详见 ${dir}/report.json`)
  if (failures.length || Object.values(report.traffic).some(t => t.faults.length)) process.exitCode = 1
}

main().catch(e => { console.error(e); process.exitCode = 1 })
