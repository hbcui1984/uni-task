const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { isDeepStrictEqual } = require('node:util')
const { chromium } = require('playwright')

const server = new URL(process.argv[2])
assert.ok(['http:', 'https:'].includes(server.protocol) && ['localhost', '127.0.0.1', '[::1]'].includes(server.hostname), '需要本机 Web 开发服务器地址')
const output = process.argv[3]
const base = '/uni_modules/uni-id-pages/pages/'
const pages = {
  login: { route: 'login/login-withpwd', fields: 2, links: 2, fab: '短信验证码' },
  register: { route: 'register/register', fields: 4, links: 2, captcha: true },
  email: { route: 'register/register-by-email', fields: 5, links: 2, captcha: true, send: '获取邮箱验证码' },
  retrieve: { route: 'retrieve/retrieve', fields: 4, links: 2, captcha: true, send: '获取短信验证码' },
  recoverEmail: { route: 'retrieve/retrieve-by-email', fields: 4, links: 2, captcha: true, send: '获取邮箱验证码' },
  admin: { route: 'register/register-admin', fields: 4, links: 1 },
  sms: { route: 'login/login-withoutpwd', fields: 1, fab: '账号登录' },
  smsCode: { route: 'login/login-smscode', fields: 1, captcha: true, send: '获取短信验证码' }
}

function initBrowser(theme) {
  localStorage.setItem('uni-task-theme', theme)
  const image = 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="44"><text x="22" y="30" font-size="21">DEMO</text></svg>')
  // H5 启动时安装 SDK。仅给真实 captcha 组件提供离线图，其他云方法仍走网络拦截。
  let cloud
  Object.defineProperty(window, 'uniCloud', {
    configurable: true,
    get: () => cloud,
    set(api) {
      if (cloud === api) return
      cloud = api
      const importObject = api.importObject.bind(api)
      api.importObject = (name, ...args) => name === 'uni-captcha-co'
        ? { getImageCaptcha: async () => ({ captchaBase64: image }) }
        : importObject(name, ...args)
    }
  })
}

function measure(card, { desktop, spec }) {
  const issues = []
  const box = el => el.getBoundingClientRect()
  const visible = selector => [...card.querySelectorAll(selector)].filter(el => box(el).width && box(el).height)
  const inside = (a, b) => a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1
  const centerY = r => r.top + r.height / 2
  const primary = card.querySelector('.uni-btn')
  const title = visible('.title')[0]
  const fields = visible('.uni-easyinput')
  const links = visible('.link')
  const registration = spec.route.startsWith('register/')
  const desktopHeader = registration || spec.route.startsWith('retrieve/')
  const expectedLinks = desktop || !desktopHeader ? spec.links || 0 : 0
  if (fields.length !== spec.fields) issues.push(`easyinput 应有 ${spec.fields} 个，实际 ${fields.length} 个`)
  if (links.length !== expectedLinks) issues.push(`底部链接应有 ${expectedLinks} 个，实际 ${links.length} 个`)
  if (registration && Boolean(visible('.register-back').length) !== !desktop) issues.push('注册返回按钮的断点错误')
  if (Boolean(title) !== (desktop || !desktopHeader)) issues.push('卡片标题的断点错误')

  const controls = visible('.login-logo, .title, .tip, .area, .uni-easyinput, .uni-easyinput__content, .captcha-box, .short-code-btn, .checkbox-box, .agreement, .uni-btn, .link-box, .link, .fab-login-box')
  if (desktop) {
    for (const el of controls) {
      if (!inside(box(el), box(card))) issues.push(`${el.className} 超出卡片，元素底边 ${box(el).bottom}，卡片底边 ${box(card).bottom}`)
    }
    if (links.some(el => box(el).top < box(primary).bottom - 1)) issues.push('底部链接应在主按钮下方')
  }
  if (spec.fab) {
    const fab = card.querySelector('.fab-login-box')
    const a = box(fab), b = box(primary)
    if (desktop && (Math.abs(a.x + a.width / 2 - b.x - b.width / 2) > 1 || a.top < b.bottom - 1)) issues.push('快捷登录未在主按钮下方居中')
    if (!desktop && getComputedStyle(fab).position !== 'fixed') issues.push('窄屏快捷登录应固定在视口')
  }
  if (spec.captcha) {
    const row = card.querySelector('.captcha-box')
    const pic = box(row.querySelector('.captcha-img')), input = box(row.querySelector('.captcha input'))
    if (!inside(pic, box(row)) || !inside(input, box(row)) || pic.right > input.left ||
        Math.abs(centerY(pic) - centerY(input)) > 1 || !input.width || !pic.width) {
      issues.push('图形验证码与输入框应同排、互不遮挡且位于行内')
    }
    if (desktop && (pic.height !== 44 || input.height !== 44)) issues.push(`验证码图/输入高 ${pic.height}/${input.height}px`)
  }
  if (spec.send) {
    const send = card.querySelector('.short-code-btn'), row = send.closest('.box')
    const input = row.querySelector('input'), label = send.querySelector('.inner-text')
    const a = box(input), b = box(send)
    if (label.textContent.trim() !== spec.send || !inside(b, box(row)) || !inside(box(label), b) ||
        !b.width || !b.height || a.left >= b.left || a.top >= b.bottom || a.bottom <= b.top) {
      issues.push(`${spec.send} 与输入框未完整显示在同一行`)
    }
    const textRight = a.right - parseFloat(getComputedStyle(input).paddingRight)
    if (desktop && (textRight > b.left + 1 || Math.abs(centerY(a) - centerY(b)) > 1)) issues.push(`${spec.send} 与输入区布局异常，文字区右缘 ${textRight}，发送区左缘 ${b.left}，中心高度差 ${centerY(a) - centerY(b)}px`)
  }
  // 用页面和卡片作坐标原点，排除浏览器返回时的滚动偏移。
  const body = box(card.closest('uni-page-body'))
  const signature = [card, ...controls].map(el => {
    const r = box(el), s = getComputedStyle(el)
    const origin = el === card ? body : box(card)
    return [el.className, r.left - origin.left, r.top - origin.top, r.width, r.height,
      s.position, s.padding, s.margin, s.color, s.backgroundColor, s.fontFamily, s.fontSize, s.fontWeight, s.borderRadius]
  })
  const heading = title && getComputedStyle(title)
  return { issues, signature, title: heading?.color, typography: heading && `${heading.fontSize} / ${heading.fontWeight}`,
    surface: getComputedStyle(card).backgroundColor, button: getComputedStyle(primary).backgroundColor }
}

async function checkInput(row, { desktop, color, label }) {
  const field = row.querySelector('.uni-easyinput__content')
  await Promise.allSettled(field.getAnimations().map(a => a.finished))
  const issues = [], style = getComputedStyle(field)
  if (color && style.borderBottomColor !== color) issues.push(`${label} 焦点色 ${style.borderBottomColor}，预期 ${color}`)
  if (desktop) {
    const wrapper = field.querySelector('.uni-easyinput__content-input'), input = wrapper.querySelector('input')
    const heights = [row, field, wrapper, input].map(el => el.getBoundingClientRect().height)
    if (heights[0] !== 44 || heights[1] !== 44 || heights.slice(2).some(h => h !== field.clientHeight)) {
      issues.push(`${label} 外行/内容/uni-input/input 高 ${heights.join('/')}px，内容区可用 ${field.clientHeight}px`)
    }
    for (const el of [wrapper, input]) {
      const inner = getComputedStyle(el).backgroundColor
      if (!['rgba(0, 0, 0, 0)', style.backgroundColor].includes(inner)) issues.push(`${label} ${el.tagName} 背景 ${inner}，行背景 ${style.backgroundColor}`)
    }
    const send = row.closest('.box')?.querySelector('.short-code-btn')
    if (send && [...row.querySelectorAll('.content-clear-icon')].some(el => el.getBoundingClientRect().right > send.getBoundingClientRect().left + 1)) {
      issues.push(`${label} 清除图标与发送控件重叠`)
    }
  }
  return issues
}

async function exercise(page, card, desktop, color, displayOnly, issues) {
  for (const [i, row] of (await card.locator('.uni-easyinput:visible, .captcha:visible').all()).entries()) {
    const input = row.locator('input'), captcha = await row.evaluate(el => el.matches('.captcha'))
    const label = `输入框 ${i + 1}`
    if (desktop && !captcha) issues.push(...await row.evaluate(checkInput, { desktop, label }))
    if (displayOnly) continue
    await input.blur()
    if (desktop) {
      const x = await row.evaluate(el => el.querySelector('input').getBoundingClientRect().left - el.getBoundingClientRect().left + 10)
      await row.click({ position: { x, y: 2 } })
    } else {
      await input.tap({ position: { x: 10, y: 12 } })
    }
    if (!await input.evaluate(el => el === document.activeElement)) {
      issues.push(`${label} ${desktop ? '上沿点击' : '触摸'}未聚焦`)
      continue
    }
    // 图形验证码的 watcher 在第 4 位触发发送，所有字段只键入 1 位。
    await page.keyboard.insertText('7')
    if (await input.inputValue() !== '7') issues.push(`${label} 未收到键盘输入`)
    if (!captcha) issues.push(...await row.evaluate(checkInput, { desktop, color, label }))
    await input.fill('')
    await input.blur()
  }
}

async function scenario(context, width, theme, color, results) {
  const page = await context.newPage(), desktop = width >= 690
  page.setDefaultTimeout(6500)
  const errors = [], initial = {}
  let loginStyle
  page.on('pageerror', e => errors.push(e.message))
  const url = key => base + pages[key].route
  const card = key => page.locator(`uni-page[data-page="${url(key).slice(1)}"] .uni-content:visible`)
  const ready = async key => {
    await page.waitForURL(u => u.pathname === url(key))
    await card(key).locator('.uni-btn').waitFor()
  }
  const click = (key, text) => card(key).getByText(text, { exact: true })[desktop ? 'click' : 'tap']()
  const openEmail = (from, to, text) => desktop ? click(from, text) : page.evaluate(url => uni.navigateTo({ url }), url(to))
  async function inspect(key, state = key) {
    const spec = pages[key], root = card(key)
    await ready(key)
    if (spec.fab) await root.getByText(spec.fab, { exact: true }).waitFor()
    if (spec.captcha) {
      await root.locator('.captcha-img img[src^="data:image/"]').evaluate(img => img.decode())
    }
    await page.mouse.move(1, 1)
    await root.evaluate(async el => {
      if (el.contains(document.activeElement)) document.activeElement.blur()
      await document.fonts.ready
      await Promise.allSettled(el.getAnimations({ subtree: true }).filter(a => Number.isFinite(a.effect.getComputedTiming().endTime)).map(a => a.finished))
    })
    const { issues, signature, title, typography, surface, button } = await root.evaluate(measure, { desktop, spec })
    if (await page.locator('.header .nav-links:visible').count()) issues.push('公开账号页面显示了项目导航')
    if (button !== color) issues.push(`主按钮背景 ${button}，预期 ${color}`)
    if (state === 'login') loginStyle = { surface, title, typography }
    if (desktop && title) {
      if (title !== loginStyle.title) issues.push(`标题文字颜色 ${title} 与账号登录 ${loginStyle.title} 不同`)
      if (surface !== loginStyle.surface) issues.push(`卡片底色 ${surface} 与账号登录 ${loginStyle.surface} 不同`)
      if (typography !== loginStyle.typography) issues.push(`标题字号/字重 ${typography} 与账号登录 ${loginStyle.typography} 不同`)
    }
    if (initial[key] && !isDeepStrictEqual(initial[key], signature)) {
      const index = signature.findIndex((row, i) => !isDeepStrictEqual(row, initial[key][i]))
      issues.push(`${state} 与首次进入时的布局或样式不同，首个差异在 ${signature[index]?.[0] || '控件数量'}`)
    }
    initial[key] ??= signature
    const shot = `${state}-${width}-${theme}.png`
    if (output) await page.screenshot({ path: path.join(output, shot), animations: 'disabled' })
    results.push({ width, theme, state, title, typography, shot: output && shot, issues })
    if (spec.send) await root.getByText(spec.send, { exact: true }).click({ trial: true })
    await exercise(page, root, desktop, color, key === 'admin', issues)
  }

  await page.goto(server.origin + (theme === 'default' ? '/' : url('login')))
  await inspect('login')
  const doc = await page.evaluateHandle(() => document)
  await click('login', '注册账号')
  await inspect('register')
  await openEmail('register', 'email', '邮箱验证码注册')
  await inspect('email')
  if (desktop && theme === 'blue') {
    await click('email', '已有账号？点此登录')
  } else {
    for (const key of ['email', 'register']) {
      await ready(key)
      if (desktop) await page.goBack()
      else await click(key, '返回')
    }
  }
  await inspect('login', 'login-after-register')
  assert.ok(await doc.evaluate(original => original === document), '注册往返应在同一文档内完成')
  await click('login', '找回密码')
  await inspect('retrieve')
  await openEmail('retrieve', 'recoverEmail', '通过邮箱验证码找回密码')
  await inspect('recoverEmail')
  if (desktop) await click('recoverEmail', '返回登录')
  else {
    await page.goBack()
    await ready('retrieve')
    await page.goBack()
  }
  await ready('login')
  await click('login', '短信验证码')
  await inspect('sms')
  await click('sms', '账号登录')
  await inspect('login', 'login-after-sms')
  for (const key of ['smsCode', 'admin', 'email']) {
    await page.goto(server.origin + url(key))
    await inspect(key, `${key}-direct`)
  }
  assert.deepEqual(errors, [], '页面运行错误')
}

async function run() {
  const results = [], browser = await chromium.launch({ channel: 'chrome' })
  try {
    for (const width of [1440, 690, 689, 390]) {
      for (const [theme, color] of [['default', 'rgb(66, 185, 131)'], ['blue', 'rgb(52, 120, 212)']]) {
        const context = await browser.newContext({ viewport: { width, height: 900 }, locale: 'zh-CN', hasTouch: width < 690, serviceWorkers: 'block' })
        try {
          await context.addInitScript(initBrowser, theme)
          await context.routeWebSocket('**/*', () => {}) // 本地接管，不连接服务端。
          await context.route('**/*', route => {
            const r = route.request()
            return new URL(r.url()).origin === server.origin && r.method() === 'GET' && ['document', 'script', 'stylesheet', 'image', 'font'].includes(r.resourceType())
              ? route.continue() : route.abort('blockedbyclient')
          })
          await scenario(context, width, theme, color, results)
        } catch (e) {
          results.push({ width, theme, state: context.pages()[0]?.url(), issues: [e.message] })
        } finally { await context.close() }
        const group = results.filter(r => r.width === width && r.theme === theme)
        const failed = group.filter(r => r.issues.length)
        console.log(`${width}px ${theme}，${group.length} 个状态，${failed.length} 个失败`)
        for (const r of failed) console.error(`  ${r.state}  ${r.issues.join('；')}`)
      }
    }
  } finally { await browser.close() }
  if (output) fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(results, null, 2) + '\n')
  if (results.some(r => r.issues.length)) process.exitCode = 1
}

run().catch(error => { console.error(error); process.exitCode = 1 })
