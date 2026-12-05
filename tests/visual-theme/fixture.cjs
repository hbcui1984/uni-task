// 由 Playwright 在每个新文档内安装，数据和查询只存在于浏览器内存中。
module.exports = function installFixture(seed) {
  const people = seed?.people || [{ _id: 'u-a', nickname: 'Ada' }, { _id: 'u-b', nickname: 'Lin' }]
  const project = { _id: 'p-one', name: 'Orchid Studio', managers: ['u-a'], members: ['u-b'] }
  const calls = globalThis.__visualCalls = []
  const groups = [{ _id: 'g-one', name: 'Design QA', order: 1, project_id: project._id }]
  const tasks = (seed?.tasks || [
    { _id: 't-review', title: 'Review navigation', priority: 2, assignee: 'u-a', deadline: 1811894400000 },
    { _id: 't-icons', title: 'Prepare icon sheet', priority: 1, assignee: 'u-b', group_id: 'g-one' },
    { _id: 't-contrast', title: 'Check contrast', priority: 3, group_id: 'g-one' },
    { _id: 's-one', title: 'Review complete', priority: 1, parent_id: 't-review', status: 2, assignee: [] }
  ]).map((t, i) => ({ status: 0, order: i, project_id: project._id, content: 'Offline design review.', attachments: [], ...t }))
  const tables = { 'opendb-projects': [project, { _id: 'p-two', name: 'Paper Atlas' }], 'opendb-task': tasks,
    'uni-id-users': people, 'task-group': groups, 'task-comments': [], 'opendb-task-logs': [] }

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
    let rows = tables[name]
    let docId
    return {
      where(condition) {
        if (typeof condition === 'string') {
          if (name === 'opendb-projects' && condition.includes('archived')) return this
          if (name === 'task-group' && condition === "project_id == 'p-one'") return this
          const id = /^_id\s*==\s*"([\w-]+)"$/.exec(condition)?.[1]
          if (!id) throw Error(`未定义的 ${name} 离线查询`)
          rows = rows.filter(row => row._id === id)
        } else rows = rows.filter(row => matches(row, condition))
        return this
      },
      doc(id) { docId = id; rows = rows.filter(row => row._id === id); return this },
      field(fields) {
        if (seed && name === 'uni-id-users') {
          const keys = fields.split(',').map(key => key.trim().split('.')[0])
          rows = rows.map(row => Object.fromEntries(keys.filter(k => k in row).map(k => [k, row[k]])))
        }
        return this
      },
      orderBy() { return this }, getTemp() { return this },
      skip(n) { rows = rows.slice(n); return this }, limit(n) { rows = rows.slice(0, n); return this },
      async add(value) {
        calls.push({ method: 'add', table: name, value: structuredClone(value) })
        throw Error('离线夹具已拒绝创建')
      },
      ...(seed && name === 'opendb-task' && { async update(value) {
        calls.push({ method: 'update', id: docId, value: structuredClone(value) })
        const keys = Object.keys(value)
        if (!docId || !rows[0]?.parent_id || rows[0].status || keys.length !== 1 || !['assignee', 'deadline'].includes(keys[0])) {
          throw Error('离线夹具已拒绝非子任务负责人或日期的更新')
        }
        Object.assign(rows[0], value)
        return { result: { updated: 1 } }
      } }),
      async get(options) { return { result: { data: structuredClone(options?.getOne ? rows[0] : rows), count: rows.length } } }
    }
  }
  const db = { collection, command, action(name) { if (name !== 'add-project') throw Error(name); return db } }
  globalThis.__visualCloud = {
    database: () => db, databaseForJQL: () => db,
    ...(seed?.fileURLs && { getTempFileURL: async ({ fileList }) => ({
      fileList: fileList.map(fileID => ({ fileID, tempFileURL: seed.fileURLs[fileID] }))
    }) }),
    mixinDatacom: { props: { collection: { type: String, default: '' } } },
    getCurrentUserInfo: () => ({ uid: null, tokenExpired: 0 }),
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
      if (name === 'project-co') return { getMembersList: async () => seed
        ? people.map(({ _id, nickname, avatar_file, avatar }) => ({ _id, nickname, avatar: avatar_file?.url || avatar || '' }))
        : structuredClone(people) }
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
