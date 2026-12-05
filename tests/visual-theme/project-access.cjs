const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { chromium } = require('playwright')
const { expect } = require('playwright/test')
const build = require('./build.cjs')
const { openSession, routes } = require('./browser.cjs')

const projectName = 'Orchid Studio'
const projectDescription = 'Offline studio project.'
const id = 'p-one'
const invalid = '邀请码无效或已过期'
Object.assign(routes, {
  projectEdit: `/pages/opendb-projects/edit?id=${id}`,
  legacyInvite: `/pages/opendb-projects/member?id=${id}#/pages/opendb-projects/join?code=studio`,
  expiredInvite: '/pages/opendb-projects/join?code=OLD000'
})

const text = (scope, label) => scope.getByText(label, { exact: true })
const toast = (page, label) => text(page.locator('uni-toast'), label)
const calls = page => page.evaluate(() => globalThis.__visualCalls)
const waitForPage = (page, route, projectId) => page.waitForURL(url => url.pathname === `/pages/${route}` &&
  (!projectId || url.searchParams.get('id') === projectId))
const nameInput = page => page.locator('.page-wrapper .uni-easyinput input:visible')
const descriptionInput = page => page.locator('.page-wrapper .uni-textarea-border textarea:visible')

async function openSettings({ page, width }) {
  await page.locator(width === 390 ? '.task-navigation .nav-action-btn' : '[aria-label="项目菜单"]').click()
  await page.locator('.uni-actionsheet__cell:visible').filter({ hasText: '项目设置' }).click()
  await waitForPage(page, 'opendb-projects/edit', id)
  await expect(nameInput(page)).toHaveValue(projectName)
}

async function verifyInvite(page, code) {
  await page.locator('.code-input input').fill(code)
  await page.locator('.check-btn').click()
  await expect(page.locator('.join-content .project-name')).toHaveText(projectName)
}

async function main() {
  assert.ok(process.argv[2], '用法 node tests/visual-theme/project-access.cjs <临时产物目录>')
  const dir = fs.realpathSync(process.argv[2])
  assert.ok(dir.startsWith(fs.realpathSync(os.tmpdir()) + path.sep), '产物目录须位于系统临时目录内')
  const { dist, compilerVersion } = build(path.resolve(__dirname, '../..'), dir,
    ['add', 'edit', 'member', 'join', 'list-archived'].map(page => `pages/opendb-projects/${page}`))
  const browser = await chromium.launch({ channel: 'chrome', executablePath: process.env.CHROME_PATH,
    args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'] })
  const report = { compilerVersion, dist, chrome: browser.version(), cases: {} }

  async function run(name, width, projectAccess, verify) {
    const result = report.cases[name] = { width, uid: projectAccess.uid }
    const session = await openSession(browser, dist, width, width === 390, { projectAccess })
    const { page, ctx, faults, traffic } = session
    try {
      await verify(session)
      assert.deepEqual(faults, [], '页面错误或意外的资源请求')
      result.pass = true
    } catch (error) {
      result.pass = false
      result.error = error.message
      await page.screenshot({ path: path.join(dir, `${name}-failure.png`), animations: 'disabled' }).catch(() => {})
    } finally {
      result.url = page.url()
      result.calls = await calls(page).catch(() => null)
      result.traffic = traffic()
      await ctx.close()
    }
  }

  try {
    await run('create-project', 1440, { uid: 'u-a' }, async ({ page, go }) => {
      await go('projects')
      const list = page.locator('.projects-page .project-items')
      await expect(text(list, projectName)).toBeVisible()
      await expect(text(list, 'Paper Atlas')).toBeHidden()
      await text(page, '新建项目').click()
      await waitForPage(page, 'opendb-projects/add')
      const name = 'Ink Workshop'
      await page.locator('.uni-container .uni-easyinput input:visible').fill(name)
      await text(page, '提交').click()
      await waitForPage(page, 'opendb-projects/list')
      await expect(text(list, name)).toBeVisible()
      assert.deepEqual(await calls(page), [{ method: 'createProject', value: { name } }])
    })

    await run('admin-settings', 1440, { uid: 'u-a' }, async session => {
      const { page, go } = session
      await go('projects')
      await text(page, projectName).click()
      await openSettings(session)
      await expect(descriptionInput(page)).toHaveValue(projectDescription)
      const name = 'Orchid Lab'
      const description = 'Updated by Ada.'
      await nameInput(page).fill(name)
      await descriptionInput(page).fill(description)
      await text(page, '保存修改').click()
      await waitForPage(page, 'opendb-task/list', id)
      await expect(page.locator('.task-list-page .workspace-title')).toHaveText(name)
      assert.deepEqual(await calls(page), [
        { method: 'getMembersList', id }, { method: 'updateProject', id, patch: { name, description } }
      ])
    })

    await run('member-switches', 1440, { uid: 'u-a', failRemoveOnce: true }, async session => {
      const { page, go } = session
      await go('tasks')
      await openSettings(session)
      await text(page, '管理成员').click()
      await waitForPage(page, 'opendb-projects/member', id)
      const card = nickname => page.locator('.member-card').filter({ has: text(page, nickname) })
      const manager = card('Ada')
      const user = card('Jo')
      const toggle = user.locator('.member-switch')
      const checked = user.locator('.uni-switch-input-checked')
      const role = text(user, '成员')
      await expect(text(manager, '管理员')).toBeVisible()
      await expect(manager.locator('.member-switch[disabled] .uni-switch-input-checked')).toBeVisible()
      await manager.locator('.member-switch').click()
      await expect(manager.locator('.uni-switch-input-checked')).toBeVisible()
      await expect(checked).toBeHidden()
      await toggle.click()
      await expect(checked).toBeVisible()
      await expect(role).toBeVisible()
      await expect(user.locator('.member-switch:not([disabled])')).toBeVisible()
      await toggle.click()
      await expect(toast(page, '模拟移除失败')).toBeVisible()
      await expect(checked).toBeVisible()
      await expect(role).toBeVisible()
      await expect(user.locator('.member-switch:not([disabled])')).toBeVisible()
      await toggle.click()
      await expect(checked).toBeHidden()
      await expect(role).toBeHidden()
      await expect(user.locator('.member-switch:not([disabled])')).toBeVisible()
      assert.deepEqual(await calls(page), [
        { method: 'getMembersList', id }, { method: 'getAllUsersWithMemberStatus', id },
        { method: 'addMember', id, userId: 'u-c' }, { method: 'removeMember', id, userId: 'u-c' },
        { method: 'removeMember', id, userId: 'u-c' }
      ])
    })

    await run('cover-removal-and-archive', 1440, { uid: 'u-a' }, async session => {
      const { page, go } = session
      const confirm = page.locator('uni-modal .uni-modal__btn_primary:visible')
      await go('projects')
      await text(page, projectName).click()
      await openSettings(session)
      await expect(page.locator('.cover-preview img')).toHaveAttribute('src', '/static/logo.png')
      await page.locator('.btn-remove-cover').click()
      await expect(text(page.locator('uni-modal'), '确定要删除项目封面吗？')).toBeVisible()
      await confirm.click()
      await expect(page.locator('.cover-preview')).toBeHidden()
      await expect(text(page, '点击上传封面')).toBeVisible()
      await text(page.locator('.danger-zone'), '归档').click()
      await expect(text(page.locator('uni-modal'), '归档后项目将从活跃列表中移除，确认归档吗？')).toBeVisible()
      await confirm.click()
      await expect(toast(page, '项目已归档')).toBeVisible()
      await waitForPage(page, 'opendb-task/list', id)
      await page.locator('[aria-label="返回项目列表"]').click()
      await expect(text(page.locator('.projects-page'), '暂无项目')).toBeVisible()
      await text(page, '查看已归档项目').click()
      await waitForPage(page, 'opendb-projects/list-archived')
      await expect(text(page.locator('.project-item'), projectName)).toBeVisible()
      assert.deepEqual(await calls(page), [
        { method: 'getMembersList', id }, { method: 'updateProject', id, patch: { cover: null } },
        { method: 'deleteFile', fileList: ['/static/logo.png'] }, { method: 'toggleArchive', id, archived: true }
      ])
    })

    await run('member-read-only', 390, { uid: 'u-b' }, async session => {
      const { page, go } = session
      await go('projects')
      await text(page, projectName).click()
      await openSettings(session)
      await expect(descriptionInput(page)).toHaveValue(projectDescription)
      await expect(nameInput(page)).toBeDisabled()
      await expect(descriptionInput(page)).toBeDisabled()
      await expect(page.locator('.permission-notice')).toBeVisible()
      await expect(page.locator('.form-button-group, .btn-manage-members, .cover-actions, .danger-zone')).toHaveCount(0)
      assert.deepEqual(await calls(page), [{ method: 'getMembersList', id }])
    })

    await run('nonmember-project', 390, { uid: 'u-c' }, async ({ page, go }) => {
      await go('projects')
      const list = page.locator('.projects-page .project-items')
      await expect(text(list, 'Paper Atlas')).toBeVisible()
      await expect(text(list, projectName)).toBeHidden()
      await go('projectEdit')
      await expect(text(page.locator('uni-modal'), '项目不存在或您无权查看')).toBeVisible()
      await expect(nameInput(page)).toHaveValue('')
      await expect(text(page, '保存修改')).toBeHidden()
      assert.deepEqual(await calls(page), [])
    })

    await run('invite-existing-member', 390, { uid: 'u-b' }, async ({ page, go }) => {
      await go('legacyInvite')
      await waitForPage(page, 'opendb-projects/join')
      await expect(page.locator('.join-content .project-name')).toHaveText(projectName)
      await expect(page.locator('.join-content .project-desc')).toHaveText(projectDescription)
      await expect(page.locator('.join-status .status-text')).toHaveText('您已是该项目成员')
      await expect(page.locator('.join-btn')).toHaveCount(0)
      assert.deepEqual(await calls(page), [{ method: 'getInviteProject', code: 'STUDIO' }])
    })

    const joinedName = 'Orchid & Ink / QA'
    await run('invite-retry-and-join', 390, { uid: 'u-c', expireOnJoin: 'RENEW1', joinName: joinedName }, async ({ page, go }) => {
      await go('expiredInvite')
      await expect(toast(page, invalid)).toBeVisible()
      await expect(page.locator('.code-input input')).toBeEditable()
      await verifyInvite(page, 'studio')
      await expect(toast(page, invalid)).toBeHidden()
      await page.locator('.join-btn').click()
      await expect(toast(page, invalid)).toBeVisible()
      await expect(page.locator('.join-content .project-card')).toBeHidden()
      await verifyInvite(page, 'renew1')
      await page.locator('.join-btn').click()
      await waitForPage(page, 'opendb-task/list', id)
      // H5 路由会再次编码传给 redirectTo 的查询值。
      assert.equal(decodeURIComponent(new URL(page.url()).searchParams.get('name')), joinedName)
      await expect(page.locator('.task-navigation .navbar-title')).toHaveText(joinedName)
      await expect(text(page, 'Review navigation')).toBeVisible()
      assert.deepEqual(await calls(page), [
        { method: 'getInviteProject', code: 'OLD000' }, { method: 'getInviteProject', code: 'STUDIO' },
        { method: 'joinByInviteCode', code: 'STUDIO', expectedId: id }, { method: 'getInviteProject', code: 'RENEW1' },
        { method: 'joinByInviteCode', code: 'RENEW1', expectedId: id }, { method: 'getMembersList', id }
      ])
    })
  } finally {
    await browser.close()
    fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report, null, 2))
  }
  const results = Object.values(report.cases)
  const passed = results.filter(result => result.pass).length
  console.log(`${passed}/${results.length} 个场景通过。报告 ${path.join(dir, 'report.json')}`)
  if (passed !== results.length) process.exitCode = 1
}

main().catch(error => { console.error(error); process.exitCode = 1 })
