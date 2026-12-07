// 由 Playwright 在每个新文档内安装，数据和查询只存在于浏览器内存中。
module.exports = function installFixture(seed) {
  const access = seed?.projectAccess
  const uid = access?.uid ?? seed?.viewerUid ?? null
  const people = seed?.people || [{ _id: 'u-a', nickname: 'Ada' }, { _id: 'u-b', nickname: 'Lin' },
    ...(access ? [{ _id: 'u-c', nickname: 'Jo' }] : [])]
  if (uid) {
    const userInfo = people.find(user => user._id === uid)
    if (!userInfo) throw Error(`缺少离线用户 ${uid}`)
    localStorage.setItem('uni-id-pages-userInfo', JSON.stringify({ type: 'object', data: userInfo }))
  }
  const project = { _id: 'p-one', name: 'Orchid Studio', managers: ['u-a'], members: ['u-b'],
    ...(access && { description: 'Offline studio project.', cover: { url: '/static/logo.png', name: 'logo.png', size: 256 },
      archived: false, invite_code: 'STUDIO', invite_code_expires: Date.now() + 48 * 60 * 60 * 1000 }) }
  const projects = [project, { _id: 'p-two', name: 'Paper Atlas', ...(access && { managers: ['u-c'], members: [] }) }]
  const calls = globalThis.__visualCalls = []
  const groups = [{ _id: 'g-one', name: 'Design QA', order: 1, project_id: project._id }]
  const tasks = (seed?.tasks || [
    { _id: 't-review', title: 'Review navigation', priority: 2, assignee: 'u-a', deadline: 1811894400000 },
    { _id: 't-icons', title: 'Prepare icon sheet', priority: 1, assignee: 'u-b', group_id: 'g-one' },
    { _id: 't-contrast', title: 'Check contrast', priority: 3, group_id: 'g-one' },
    { _id: 's-one', title: 'Review complete', priority: 1, parent_id: 't-review', status: 2, assignee: [] }
  ]).map((t, i) => ({ status: 0, order: i, project_id: project._id, content: 'Offline design review.', attachments: [], ...t }))
  const tables = { 'opendb-projects': projects, 'opendb-task': tasks,
    'uni-id-users': people, 'task-group': groups, 'task-comments': [], 'opendb-task-logs': [] }

  const role = (row, userId = uid) => row?.managers?.includes(userId) ? 'manager' : row?.members?.includes(userId) ? 'member' : ''
  const findProject = id => projects.find(row => row._id === id)
  const denied = { errCode: 'PERMISSION_DENIED', errMsg: '无权操作项目' }
  const rejectAdd = (table, value) => {
    calls.push({ method: 'add', table, value: structuredClone(value) })
    throw Error('离线夹具已拒绝创建')
  }
  const predicate = test => ({ test, or: next => predicate(v => test(v) || next.test(v)) })
  const command = { neq: value => predicate(v => v !== value), eq: value => predicate(v => v === value),
    exists: yes => predicate(v => (v !== undefined) === yes), in: values => predicate(v => values.includes(v)),
    or: parts => predicate(row => parts.some(part => matches(row, part))) }
  function matches(row, condition) {
    if (condition.test) return condition.test(row)
    return Object.entries(condition).every(([key, value]) => {
      const actual = row[key]
      if (value?.test) return value.test(actual)
      if (Array.isArray(actual) && typeof value === 'string') return actual.includes(value)
      return actual === value
    })
  }
  function collection(name, users) {
    if (seed && users) return { async get() {
      const result = await name.get()
      const members = (await users.get()).result.data
      for (const row of result.result.data.filter(row => row.parent_id)) {
        for (const key of ['assignee', 'completion_uid']) row[key] = members.filter(member => member._id === row[key])
      }
      return result
    } }
    if (typeof name === 'object') return name // getTemp 联表查询使用首表的只读结果
    if (!Object.hasOwn(tables, name)) throw Error(`缺少离线表 ${name}`)
    const projectRead = access && name === 'opendb-projects'
    let rows = projectRead ? projects.filter(row => role(row)) : tables[name]
    let docId
    let projectFields
    return {
      where(condition) {
        if (typeof condition === 'string') {
          if (projectRead) {
            const archive = /^\(managers==\$cloudEnv_uid \|\| members==\$cloudEnv_uid\) && archived (==|!=) true$/.exec(condition)
            if (archive) {
              rows = rows.filter(row => (row.archived === true) === (archive[1] === '=='))
              return this
            }
            if (condition.includes('archived')) throw Error('未定义的项目归档筛选')
          }
          if (name === 'opendb-projects' && condition.includes('archived')) return this
          if (name === 'uni-id-users' && condition === '_id==$cloudEnv_uid') {
            rows = rows.filter(row => row._id === uid)
            return this
          }
          if (name === 'task-group' && condition === "project_id == 'p-one'") return this
          const id = /^_id\s*==\s*"([\w-]+)"$/.exec(condition)?.[1]
          if (!id) throw Error(`未定义的 ${name} 离线查询`)
          rows = rows.filter(row => row._id === id)
        } else rows = rows.filter(row => matches(row, condition))
        return this
      },
      doc(id) { docId = id; rows = rows.filter(row => row._id === id); return this },
      field(fields) {
        if (projectRead) projectFields = fields.split(',').map(key => key.trim()).filter(key => !['invite_code', 'invite_code_expires'].includes(key))
        if (seed && name === 'uni-id-users') {
          const keys = fields.split(',').map(key => key.trim().split('.')[0])
          rows = rows.map(row => Object.fromEntries(keys.filter(k => k in row).map(k => [k, row[k]])))
        }
        return this
      },
      orderBy() { return this }, getTemp() { return this },
      skip(n) { rows = rows.slice(n); return this }, limit(n) { rows = rows.slice(0, n); return this },
      async add(value) { return rejectAdd(name, value) },
      ...(access && name === 'opendb-task' && { async count() { return { result: { total: rows.length } } } }),
      ...(seed && name === 'opendb-task' && { async update(value) {
        calls.push({ method: 'update', id: docId, value: structuredClone(value) })
        const keys = Object.keys(value)
        if (!docId || !rows[0]?.parent_id || rows[0].status || keys.length !== 1 || !['assignee', 'deadline'].includes(keys[0])) {
          throw Error('离线夹具已拒绝非子任务负责人或日期的更新')
        }
        Object.assign(rows[0], value)
        return { result: { updated: 1 } }
      } }),
      async get(options) {
        if (projectRead && !projectFields) throw Error('离线项目读取须显式指定字段')
        const data = projectRead
          ? rows.map(row => Object.fromEntries(projectFields.filter(key => key in row).map(key => [key, row[key]])))
          : rows
        return { result: { data: structuredClone(options?.getOne ? data[0] : data), count: data.length } }
      }
    }
  }
  const invalidInvite = { errCode: 'INVITE_INVALID', errMsg: '邀请码无效或已过期' }
  const findInvite = code => projects.find(row => row.invite_code === code && row.invite_code_expires > Date.now() && !row.archived)
  const inviteData = row => ({ _id: row._id, name: row.name, description: row.description, role: role(row) })
  let failRemoveOnce = access?.failRemoveOnce
  let expireOnJoin = access?.expireOnJoin
  const db = { collection, command, action(name) { if (name !== 'add-project') throw Error(name); return db } }
  globalThis.__visualCloud = {
    database: () => db, databaseForJQL: () => db,
    ...(seed?.fileURLs && { getTempFileURL: async ({ fileList }) => ({
      fileList: fileList.map(fileID => ({ fileID, tempFileURL: seed.fileURLs[fileID] }))
    }) }),
    ...(access && { async deleteFile({ fileList }) {
      calls.push({ method: 'deleteFile', fileList: structuredClone(fileList) })
      return { fileList: fileList.map(fileID => ({ fileID, code: 'SUCCESS' })) }
    } }),
    mixinDatacom: { props: { collection: { type: String, default: '' } } },
    getCurrentUserInfo: () => ({ uid, tokenExpired: uid ? Number.MAX_SAFE_INTEGER : 0 }),
    importObject(name) {
      if (name === 'task-logs-co' && seed?.logPages) return {
        async getAllLogs({ page, project_id }) {
          const reply = seed.logPages[calls.length]
          calls.push({ page, projectId: project_id || '' })
          if (!reply || reply.reject) throw Error('模拟动态请求失败')
          if (reply.hold) {
            await new Promise(resolve => { globalThis.__visualReleaseLogs = resolve })
          }
          return reply.response
        }
      }
      if (name === 'uni-id-co') return {
        getAccountInfo: async () => ({ isPasswordSet: false }),
        async loginBySms() {
          calls.push({ method: 'loginBySms' })
          throw { errCode: 'uni-id-captcha-required' }
        }
      }
      if (name === 'uni-captcha-co') return { getImageCaptcha: async () => ({
        captchaBase64: 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="44"><text x="12" y="30" font-size="22">TEST</text></svg>')
      }) }
      if (name === 'project-co') return {
        async getMembersList(id) {
          if (!seed) return structuredClone(people)
          let users = people
          if (access) {
            calls.push({ method: 'getMembersList', id })
            const row = findProject(id)
            if (!role(row)) return denied
            users = users.filter(user => role(row, user._id))
          }
          return users.map(({ _id, nickname, avatar_file, avatar }) => ({ _id, nickname, avatar: avatar_file?.url || avatar || '' }))
        },
        async createProject(value) {
          if (!access) return rejectAdd('opendb-projects', value)
          calls.push({ method: 'createProject', value: structuredClone(value) })
          if (!uid) return denied
          const id = `p-created-${projects.length - 1}`
          projects.push({ _id: id, name: value.name, managers: [uid], members: [], archived: false })
          return { errCode: 0, id }
        },
        ...(access && {
          async updateProject(id, patch) {
            calls.push({ method: 'updateProject', id, patch: structuredClone(patch) })
            const row = findProject(id)
            if (role(row) !== 'manager') return denied
            Object.assign(row, structuredClone(patch))
            return { errCode: 0, errMsg: '更新成功' }
          },
          async toggleArchive(id, archived) {
            calls.push({ method: 'toggleArchive', id, archived })
            const row = findProject(id)
            if (role(row) !== 'manager') return denied
            row.archived = archived
            row.archived_date = archived ? Date.now() : null
            return { errCode: 0, errMsg: archived ? '项目已归档' : '已取消归档', data: { archived } }
          },
          async getAllUsersWithMemberStatus(id) {
            calls.push({ method: 'getAllUsersWithMemberStatus', id })
            const row = findProject(id)
            if (role(row) !== 'manager') return denied
            const userList = people.map(({ _id, nickname }) => {
              const userRole = role(row, _id)
              return { _id, nickname, join_project: Boolean(userRole),
                role_in_project: userRole === 'manager' ? '管理员' : userRole === 'member' ? '成员' : null }
            })
            return { members: [...row.members], userList }
          },
          async addMember(id, userId) {
            calls.push({ method: 'addMember', id, userId })
            const row = findProject(id)
            if (role(row) !== 'manager' || role(row, userId)) return denied
            row.members.push(userId)
            return { errCode: 0 }
          },
          async removeMember(id, userId) {
            calls.push({ method: 'removeMember', id, userId })
            const row = findProject(id)
            if (role(row) !== 'manager' || role(row, userId) !== 'member') return denied
            if (failRemoveOnce) {
              failRemoveOnce = false
              return { errCode: 'REMOVE_FAILED', errMsg: '模拟移除失败' }
            }
            row.members = row.members.filter(member => member !== userId)
            return { errCode: 0 }
          },
          async getInviteProject(code) {
            calls.push({ method: 'getInviteProject', code })
            const row = findInvite(code)
            if (!uid || !row) throw invalidInvite
            return { errCode: 0, data: inviteData(row) }
          },
          async joinByInviteCode(code, expectedId) {
            calls.push({ method: 'joinByInviteCode', code, expectedId })
            const row = findInvite(code)
            if (!uid || !row || row._id !== expectedId) throw invalidInvite
            if (expireOnJoin) {
              row.invite_code = expireOnJoin
              expireOnJoin = null
              throw invalidInvite
            }
            if (!role(row)) row.members.push(uid)
            if (access.joinName) row.name = access.joinName
            return { errCode: 0, data: inviteData(row) }
          }
        })
      }
      if (name === 'task-co') return { async changeState(id, status) {
        if (id !== 't-review' || status !== 2) throw Error('意外的离线状态变更')
        tasks.find(t => t._id === id).status = status
        calls.push({ method: 'changeState', id, status })
        return { errCode: 0 }
      } }
      return {}
    }
  }
}
