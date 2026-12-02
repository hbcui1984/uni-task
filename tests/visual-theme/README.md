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

## 项目与任务列表布局

`list-layout.cjs` 在 320、375、390、767、768、799、800、1200、1279、1280、1440、1920px 各测 Vue 绿、晴空蓝。每组点击 `Orchid Studio` 进入任务列表，打开筛选，折叠再展开 `Design QA`，点击返回。1440px 的两页还在原会话中依次缩放到 799、390、800、1440px，并与同宽首次进入的边界比较。

桌面任务行会实测从已分组和未分组任务移到侧边编辑、删除图标的鼠标路径。在 800px 和 1920px 下还会打开编辑页并返回，核对删除确认框中的任务名并取消。

`subtask-assignee.cjs` 从主任务列表点进详情，对照两处负责人的头像、首字符、姓名及颜色，检查每行的日期边界，并实际更换、清空负责人及修改不同子任务的日期。运行 `NODE_PATH="$R/tools/node_modules" "$HBUILDER_NODE" tests/visual-theme/subtask-assignee.cjs "$R"` 可生成两套主题在 320、390、768、1440px 下的截图和报告。

```sh
# 修前取证，BEFORE_DIST 是 build.cjs 已编译的旧版离线 dist
NODE_PATH="$R/tools/node_modules" "$HBUILDER_NODE" tests/visual-theme/list-layout.cjs "$R" "$BEFORE_DIST"
# 修后重新编译当前工作树并验收
NODE_PATH="$R/tools/node_modules" "$HBUILDER_NODE" tests/visual-theme/list-layout.cjs "$R"
```

`layout-before-*` 或 `layout-after-*` 保存截图和 `report.json`。`[left, right]` 为视口内的 CSS 像素坐标，几何容差 1px。手机导航与沉浸页头可以全宽，项目卡、任务组、窄屏操作栏和底部入口须对齐。桌面从 800px 起检查两页渐变、内外边距、按钮归属和主副标题层级，H5 任务行从 768px 起切换。两种运行方式都按修后布局判定，有偏差即返回非零。

修后选择器沿用两页根 `.workspace-list-page`、项目页头 `.workspace-list-header` 和桌面任务页头 `.pc-page-header.workspace-list-header`。61 状态与表单套件的 `baseline`、`repeat` 支持历史页面，`after` 按新页头采样。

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

## Web 账号表单

`login.cjs` 使用本机 Chrome，在 1440、690、689、390px 上分别运行默认绿和晴空蓝。`WEB_URL` 取当前项目 HBuilderX Web 控制台的本机地址。在项目根目录运行，沿用上文的 Playwright 工具目录和 HBuilderX Node。

```sh
AUTH_OUT=$(mktemp -d "${TMPDIR%/}/uni-agent/web-auth.XXXXXX")
mkdir "$AUTH_OUT/baseline" "$AUTH_OUT/after"
NODE_PATH="$R/tools/node_modules" "$HBUILDER_NODE" tests/visual-theme/login.cjs "$WEB_URL" "$AUTH_OUT/baseline"
# 产品样式生效后，在同一台机器复跑
NODE_PATH="$R/tools/node_modules" "$HBUILDER_NODE" tests/visual-theme/login.cjs "$WEB_URL" "$AUTH_OUT/after"
```

每组在独立的未登录会话中依次访问账号登录、用户名注册、邮箱注册、返回登录、手机找回和邮箱找回，再切换短信与账号登录。桌面用底部链接或浏览器后退，窄屏用触摸和原有返回按钮。窄屏没有邮箱入口的两步使用 `uni.navigateTo`，保留当前文档。另直达邮箱注册、短信验证码输入页和管理员注册页。管理员页只测展示。

桌面逐项测量 easyinput 外行、内容层、`uni-input` 和原生 `input`。外行高 44px，两个输入层须填满可用内容区，聚焦下划线占用的高度按实测扣除。在距上沿 2px 处点击，再键入一个字符，分别验证实际焦点、输入值和品牌色。检查还覆盖卡片与底部链接、标题样式、公开页面的导航、图形验证码的图文对齐，以及获取验证码按钮与可编辑区的边界。窄屏使用触摸验证输入、返回按钮和固定的快捷登录入口。

测试仅放行开发服务器同源静态资源的 GET 请求，拦截 XHR、fetch、WebSocket 和 Service Worker。真实验证码组件的取图方法在浏览器测试上下文中返回 `DEMO` 离线图。图形验证码只输入 1 位，避开自动发送的 4 位条件。发送控件只做 Playwright `trial` 命中检查，表单保持未提交。

带截图目录时，每组输出 11 张同名可对照的 PNG 和逐状态记录，汇总在 `report.json`。对照 `login` 与 `login-after-register` 可检查同一文档内返回登录后的变化，对照 `email` 与 `email-direct` 可检查懒加载样式的影响。脚本自动比较这两组的实测布局和样式，任一断言失败均返回非零退出码。

`account-forms.cjs` 在离线构建中加载 13 个账号页面及图形验证码弹窗，使用内存夹具提供账号资料和验证码图。它在 690px 和 1440px 下检查两套主题，包括绑手机、设置和修改密码、实名认证、修改昵称弹窗、清除按钮的实际点击区域。每次复测会在指定目录下生成独立的报告和截图。

```sh
NODE_PATH="$R/tools/node_modules" "$HBUILDER_NODE" tests/visual-theme/account-forms.cjs "$AUTH_OUT"
```
