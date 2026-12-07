const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { createRequire } = require('node:module')

module.exports = function build(project, output, extraPages = []) {
  const cli = process.env.HBUILDER_CLI
  const plugins = process.env.HBUILDER_PLUGINS || (cli && path.resolve(path.dirname(cli), '../HBuilderX/plugins')) ||
    path.resolve(path.dirname(fs.realpathSync(process.execPath)), '..')
  if (!fs.existsSync(path.join(plugins, 'uniapp-cli-vite/package.json'))) throw Error('请使用 HBuilderX 自带 Node，或设置 HBUILDER_PLUGINS。')
  const compiler = path.join(plugins, 'uniapp-cli-vite')
  const fromCompiler = createRequire(path.join(compiler, 'package.json'))
  const scratch = fs.mkdtempSync(path.join(output, 'build-'))
  const stage = path.join(scratch, 'app')
  fs.mkdirSync(stage)
  const readProject = name => fs.readFileSync(path.join(project, name), 'utf8')
  const write = (name, value) => fs.writeFileSync(path.join(stage, name), value)

  const entry = fs.existsSync(path.join(project, 'main.ts')) ? 'main.ts' : 'main.js'
  const starterConfig = fs.existsSync(path.join(project, 'uni-starter.config.ts')) ? 'uni-starter.config.ts' : 'uni-starter.config.js'
  for (const name of ['App.vue', entry, 'index.html', 'uni.scss', 'package.json', starterConfig,
    'common', 'components', 'js_sdk', 'pages', 'static', 'store', 'utils', 'windows', 'uni_modules']) {
    fs.cpSync(path.join(project, name), path.join(stage, name), {
      recursive: true,
      filter: file => !/^(?:uniCloud(?:-.*)?|node_modules|\.git|\.DS_Store|\.env.*|tests|uni-config-center)$/i.test(path.basename(file))
    })
  }

  // 测试工程只导入路由的显示配置。云空间、账号和项目 manifest 不进入构建。
  fromCompiler('@dcloudio/uni-cli-shared/dist/preprocess/context').initPreContext('h5')
  const { parseJson } = fromCompiler('@dcloudio/uni-cli-shared/dist/json/json')
  const { pages, tabBar, topWindow, globalStyle, easycom } = parseJson(readProject('pages.json'), true, 'pages.json')
  const paths = [...tabBar.list.map(item => item.pagePath), 'pages/opendb-task/list', 'pages/opendb-task/detail',
    'pages/ucenter/settings/settings', 'uni_modules/uni-id-pages/pages/login/login-withpwd', ...extraPages]
  write('pages.json', JSON.stringify({ pages: pages.filter(p => paths.includes(p.path)), tabBar, topWindow, globalStyle, easycom }))
  write('manifest.json', JSON.stringify({ name: 'uni-task', vueVersion: '3', locale: 'zh-Hans', transformPx: false, h5: { router: { mode: 'history' } } }))
  fs.copyFileSync(path.join(project, 'vite.config.js'), path.join(stage, 'project.config.js'))
  fs.copyFileSync(path.join(__dirname, 'fixture-vite.mjs'), path.join(stage, 'vite.config.js'))

  const modules = path.join(stage, 'node_modules')
  fs.mkdirSync(modules)
  for (const name of ['@dcloudio', 'vue', 'vuex', 'vite']) {
    fs.symlinkSync(path.join(compiler, 'node_modules', name), path.join(modules, name), 'dir')
  }
  for (const name of ['qrcodejs2', 'sortablejs']) {
    fs.symlinkSync(fs.realpathSync(path.join(project, 'node_modules', name)), path.join(modules, name), 'dir')
  }

  const dist = path.join(scratch, 'dist')
  const args = [fromCompiler.resolve('@dcloudio/vite-plugin-uni/bin/uni.js'), 'build', '-p', 'h5']
  const log = path.join(output, 'compiler.log')
  const fd = fs.openSync(log, 'w')
  let compiled
  try {
    compiled = spawnSync(process.execPath, args, {
      cwd: stage, stdio: ['ignore', fd, fd], timeout: 120000,
      env: { ...process.env, HX_APP_ROOT: path.dirname(plugins), UNI_INPUT_DIR: stage, UNI_OUTPUT_DIR: dist,
        UNI_PLATFORM: 'h5', UNI_HBUILDERX_PLUGINS: plugins, UNI_PROJECT_TYPE: 'hbuilder' }
    })
  } finally { fs.closeSync(fd) }
  if (compiled.error || compiled.status !== 0 || !fs.existsSync(path.join(dist, 'index.html'))) {
    throw Error(`H5 编译失败 (${compiled.error?.message || compiled.status})，详见 ${log}`)
  }
  fs.rmSync(stage, { recursive: true })
  return { dist, compilerVersion: fromCompiler('./package.json').version }
}
