const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { createRequire } = require('node:module')

const dist = path.resolve(process.argv[2] || 'unpackage/dist/dev/mp-weixin')
const compiled = createRequire(path.join(dist, 'app.js'))
const { tabBar } = compiled('./app.json')
const storage = new Map()
const icons = tabBar.list.map(tab => tab.selectedIconPath)
let selectedColor = tabBar.selectedColor
let route = 'pages/ucenter/settings/settings'
let failIndex = 2
let writes = 0

// 使用真实的微信编译模块，仅替换宿主提供的存储、页面栈和底栏 API。
global.getCurrentPages = () => [{ route }]
require.cache[compiled.resolve('./common/vendor.js')] = { exports: { index: {
  getStorageSync: key => storage.get(key),
  setStorageSync: (key, value) => storage.set(key, value),
  setTabBarStyle(options) { writes++; selectedColor = options.selectedColor; options.success() },
  setTabBarItem(options) {
    writes++
    if (options.index === failIndex) { failIndex = -1; options.fail(); return }
    icons[options.index] = options.selectedIconPath.replace(/^\//, '')
    options.success()
  }
} } }

async function run() {
  const { app } = compiled('./store/modules/app.js')
  const { skinMixin } = compiled('./common/theme.js')
  const { tabBarSkin } = compiled('./common/tabbar-theme.js')
  const commit = (name, value) => app.mutations[name](app.state, value)
  const toggle = () => app.actions.toggleTheme({ state: app.state, commit })
  const vm = { $store: { state: { app: app.state } } }
  let pending
  vm.$nextTick = fn => { pending = Promise.resolve().then(fn) }
  const showTab = () => { tabBarSkin.onShow.call(vm); return pending }
  const checkPage = (name, hex) => {
    assert.equal(app.state.theme, name)
    assert.equal(skinMixin.computed.skin.call(vm).primary, hex)
    assert.ok(skinMixin.computed.skinStyle.call(vm).split(';').includes(`--color-primary:${hex}`))
  }

  checkPage('default', '#42b983')
  await toggle()
  checkPage('blue', '#3478d4')
  assert.equal(storage.get('uni-task-theme'), 'blue')
  assert.equal(writes, 0)
  delete require.cache[compiled.resolve('./store/modules/app.js')]
  assert.equal(compiled('./store/modules/app.js').app.state.theme, 'blue')

  route = tabBar.list[0].pagePath
  await showTab()
  await showTab()
  assert.equal(writes, 6) // 首轮五次调用，再次显示时只重试失败的一张图标。
  assert.equal(selectedColor, '#3478d4')
  assert.deepEqual(icons, tabBar.list.map(tab => tab.selectedIconPath.replace(/\.png$/, '_blue.png')))
  for (const icon of icons) assert.ok(fs.existsSync(path.join(dist, icon)), icon)
  await toggle()
  checkPage('default', '#42b983')
  assert.equal(selectedColor, tabBar.selectedColor)
  assert.deepEqual(icons, tabBar.list.map(tab => tab.selectedIconPath))
  console.log('微信编译产物通过：默认色、即时切换、偏好恢复、底栏图标更新与失败重试、切回原色。')
}

run().catch(error => { console.error(error); process.exitCode = 1 })
