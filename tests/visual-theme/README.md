# H5 离线主题回归

`run.cjs` 编译指定工作树的 Vue 3 页面、App、Vuex、topWindow 和 uni-ui 组件。测试工程保留 H5 路由的显示配置，独立生成测试 manifest 和页面清单。项目、任务、分组、成员和已完成子任务来自 `fixture.cjs`。真实的筛选逻辑、组件事件和布局都在 Chrome 中执行。

每个宽度使用一个全新的浏览器上下文。页面资源只从临时构建目录应答，CSP 和 Playwright 限制请求，WebSocket 与 Service Worker 也受限制。报告的 `blockedShadow` 记录框架外部装饰图被 CSP 拦截的次数。浏览器保持未登录状态，登录页面只采样表单外观。

## 运行

在项目根目录运行。`R` 是已创建的系统临时子目录，`BEFORE` 是指定的基线克隆。`HBUILDER_NODE` 指向带 `uniapp-cli-vite` 和 Dart Sass 的 HBuilderX 自带 Node。也可用 Node 22 并通过 `HBUILDER_PLUGINS` 指定 HBuilderX 插件目录。Chrome 使用本机安装的 `chrome` 通道，其他安装位置可通过 `CHROME_PATH` 指定。

```sh
"$HBUILDER_NODE" tests/visual-theme/run.cjs baseline "$BEFORE" "$R"
"$HBUILDER_NODE" tests/visual-theme/run.cjs repeat "$BEFORE" "$R"
"$HBUILDER_NODE" tests/visual-theme/run.cjs after . "$R"
```

在新的临时目录重建环境时，将现有的 Playwright 和 pngjs 链接到临时工具目录，或把它们所在的 `node_modules` 加入 `NODE_PATH`。本轮验证版本是 Playwright `1.59.1`、pngjs `3.4.0`。基线和 after 使用相同的编译器、Playwright、Chrome、系统和字体。

```sh
mkdir -p "$R/tools/node_modules"
ln -s "$PLAYWRIGHT_DIR" "$R/tools/node_modules/playwright"
ln -s "$PNGJS_DIR" "$R/tools/node_modules/pngjs"
```

基线应使用改动前工作树的前端源码、Vite 配置和依赖。只有 Vite 配置存在未提交改动时才需要同步该文件。构建会排除云端目录。

```sh
rsync --checksum vite.config.js "$BEFORE/"
ln -s "$PWD/node_modules" "$BEFORE/node_modules"
git -C "$BEFORE" -c core.quotepath=false diff --name-only
```

## 判定与产物

- `baseline/default/` 保存 PNG 和每个宽度的 `*-styles.json`。基线仅在全部状态通过后生成。`repeat` 重新编译并从新浏览器上下文采样。
- 视口为 `1440×900`、`390×844`、`799×900`、`800×900`，DPR 为 `1`。固定浏览器日期、时区、语言和浅色模式。窄视口同样使用鼠标以复测 CSS hover。测试分别断言操作栏 `800px`、任务行 `768px` 两个断点。
- 61 个状态覆盖项目列表、新建按钮 hover、任务操作栏、checkbox 普通与 hover、优先级选中、打开筛选、真实 select 选项高亮、应用筛选后的唯一任务、详情已勾选 SVG、登录按钮以及账号设置。
- `after-*/default/` 和 `baseline/default/` 逐像素、逐项计算样式比较。设置页额外保留真实完整截图。出现 `.theme-toggle` 时，与旧基线对比的设置页额外截图只隐藏该元素，并恢复布局。
- `after-*/blue/` 通过设置入口切换到 `blue` 后采样。报告记录 `uni-task-theme` 与控件实际继承的主色，校验点击即时生效、刷新恢复，以及页面上的渐变、按钮、checkbox、下拉高亮和导航颜色。
- `after-*/roundtrip/` 通过设置入口切回 `default` 并刷新后采样，与同一构建的初始默认主题比较全部页面，包括入口可见的设置整页。
- `report.json` 记录每个状态的差异像素数、像素总数、差异外接矩形和样式属性前后值。`diff-baseline/` 与 `diff-roundtrip/` 中的红点标出每个不同的 RGBA 像素，阈值为零。失败返回非零退出码，并保留截图、部分样式或 `compiler.log` 供定位。

## 表单交互

`interactions` 套件在 `390px` 和 `1440px` 各采 8 个状态。为它创建独立的临时目录并复用已有工具链接。

```sh
I=$(mktemp -d "$R/form-actions-XXXXXX")
ln -s "$R/tools" "$I/tools"
"$HBUILDER_NODE" tests/visual-theme/run.cjs baseline "$BEFORE" "$I" interactions
"$HBUILDER_NODE" tests/visual-theme/run.cjs repeat "$BEFORE" "$I" interactions
"$HBUILDER_NODE" tests/visual-theme/run.cjs after . "$I" interactions
```

用例从项目列表、桌面任务操作栏和移动 FAB 进入表单。按住提交按钮时读取 H5 实际生成的 `button-hover`，窄屏使用 Chrome 触摸输入，桌面使用鼠标。报告的 `actions` 记录空值校验到达的位置、项目背景渐变、checkbox 触发的内存状态变更以及四级优先级的前景和底色。夹具拒绝所有创建请求。

换肤流程从个人中心进入账号设置，点击真实主题入口，再通过浏览器后退返回。`blueSwitch`、`returnSwitch` 记录原文档和原页面节点身份以及返回瞬间显示的渐变。蓝色主色精确匹配 `#3478d4`，优先级用独立的固定颜色期望值校验。

## 微信端逻辑

微信开发构建完成后，在项目根目录运行 `node tests/visual-theme/mp.cjs`。它加载编译产物中的 Vuex、页面主题和底栏模块，用内存实现的宿主 API 校验主题恢复、四张图标的路径、再次显示时的失败重试以及切回默认色。

## Web 登录页

将运行中 Web 项目的本地地址传给 `login.cjs`。用例通过首页的登录拦截和登录页直达地址进入，点击输入行上沿并输入测试文字，检查焦点颜色及快捷登录的对齐，再切换到短信登录页。覆盖 390、689、690 和 1440px 两套配色。可选的第二个参数指定已存在的截图目录。

```sh
NODE_PATH="$R/tools/node_modules" "$HBUILDER_NODE" tests/visual-theme/login.cjs "$WEB_URL" "$R"
```
