const UID = 'project-fixture-user'
const PROJECT_ID = 'project-fixture'
const CODE = 'AB12CD'
const projects = () => uniCloudTest.db.collection('opendb-projects')
const limits = () => uniCloudTest.db.collection('project-invite-rate-limits')

function project(fields = {}) {
	return {
		_id: PROJECT_ID, name: '测试项目', description: '测试描述', archived: false,
		managers: ['manager'], members: ['member'], invite_code: CODE,
		invite_code_expires: Date.now() + 60000, ...fields
	}
}

test('匿名和无效 token 不能创建项目或验证邀请码', async () => {
	const anonymous = uniCloudTest.importObject('project-co')
	const invalid = uniCloudTest.importObject('project-co', { token: 'invalid-fixture-token' })
	expect(await anonymous.createProject({ name: '测试项目' }).catch(error => error)).toMatchObject({ errCode: 'TOKEN_INVALID' })
	expect(await invalid.getInviteProject(CODE).catch(error => error)).toMatchObject({ errCode: 'uni-id-check-token-failed' })
	expect(projects().get).not.toHaveBeenCalled()
	expect(projects().add).not.toHaveBeenCalled()
	expect(limits().update).not.toHaveBeenCalled()
})

describe('project-co 项目访问', () => {
	let client

	beforeEach(async () => {
		const users = uniCloudTest.db.collection('uni-id-users')
		users.get.mockImplementation(({ doc }) => ({ data: doc === UID ? [{ _id: UID, role: ['admin'] }] : [] }))
		users.add.mockResolvedValue({ id: UID })
		users.update.mockResolvedValue({ updated: 1 })
		uniCloudTest.db.collection('uni-id-log').add.mockResolvedValue({ id: 'project-fixture-log' })
		const auth = await uniCloudTest.triggerHttp('uni-id-co', {
			path: '/registerAdmin', method: 'POST', headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				clientInfo: { appId: '__UNI__7E10DA8', uniPlatform: 'web', platform: 'web', locale: 'zh-Hans' },
				params: { username: 'project_co_fixture', password: 'ProjectCoFixture123!' }
			})
		})
		expect(auth.errCode).toBe(0)
		expect(typeof auth.newToken?.token).toBe('string')
		client = uniCloudTest.importObject('project-co', { token: auth.newToken.token })
		limits().update.mockResolvedValue({ updated: 1 })
	})

	test('创建白名单和初始角色由服务端确定', async () => {
		projects().get.mockResolvedValue({ data: [] })
		projects().add.mockResolvedValue({ id: PROJECT_ID })
		expect(await client.createProject({ name: ' 测试项目 ', description: ' 测试描述 ',
			managers: ['other'], members: ['other'], archived: true, invite_code: CODE })).toEqual({ errCode: 0, id: PROJECT_ID })
		const [{ data }] = projects().add.mock.calls[0]
		expect(data).toEqual({ name: '测试项目', description: '测试描述', managers: [UID], members: [], archived: false,
			create_time: expect.any(Number), invite_code: expect.stringMatching(/^[A-Z0-9]{6}$/), invite_code_expires: expect.any(Number) })
		expect(data.invite_code_expires - data.create_time).toBe(48 * 60 * 60 * 1000)
	})

	test('名称和描述校验失败时不写项目', async () => {
		for (const input of [{ name: ' a ' }, { name: 'a'.repeat(51) }, { name: '合法名称', description: 'a'.repeat(501) }]) {
			expect(await client.createProject(input)).toMatchObject({ errCode: 'PARAM_ERROR' })
		}
		expect(projects().add).not.toHaveBeenCalled()
	})

	test('普通成员与非成员不能写项目或管理邀请码', async () => {
		for (const entry of [project({ members: [UID] }), project()]) {
			projects().get.mockResolvedValue({ data: [entry] })
			for (const [method, ...args] of [
				['updateProject', { cover: null }], ['addMember', 'other'], ['removeMember', 'member'],
				['toggleManager', 'member', true], ['toggleArchive', true], ['deleteProject'],
				['getInviteCode'], ['regenerateInviteCode'], ['getAllUsersWithMemberStatus']
			]) {
				expect(await client[method](PROJECT_ID, ...args)).toMatchObject({ errCode: 'PERMISSION_DENIED' })
			}
		}
		expect(projects().update).not.toHaveBeenCalled()
		expect(projects().remove).not.toHaveBeenCalled()
	})

	test('仅成员可读取成员列表，响应保留既有头像结构', async () => {
		projects().get.mockResolvedValueOnce({ data: [project()] })
			.mockResolvedValueOnce({ data: [project({ members: [UID] })] })
		expect(await client.getMembersList(PROJECT_ID)).toMatchObject({ errCode: 'PERMISSION_DENIED' })
		uniCloudTest.db.collection('uni-id-users').get.mockResolvedValue({ data: [{ _id: UID, nickname: 'Ada',
			avatar_file: { url: 'https://example.test/avatar.png' }, email: 'example@example.test' }] })
		expect(await client.getMembersList(PROJECT_ID)).toEqual([{ _id: UID, nickname: 'Ada', avatar: 'https://example.test/avatar.png' }])
	})

	test('管理员可编辑允许的字段、清空封面，并使用服务端时间归档', async () => {
		projects().get.mockResolvedValue({ data: [project({ managers: [UID] })] })
		projects().update.mockResolvedValue({ updated: 1 })
		expect(await client.updateProject(PROJECT_ID, { cover: { url: 'https://example.test/large.jpg', name: 'large.jpg', size: 2097153 } }))
			.toMatchObject({ errCode: 'PARAM_ERROR' })
		const cover = { url: 'https://example.test/project-covers/cover.jpg', name: 'cover.jpg', size: 256 }
		expect(await client.updateProject(PROJECT_ID, { cover })).toMatchObject({ errCode: 0 })
		const [[coverWrite]] = projects().update.mock.calls
		expect(Object.keys(coverWrite.data)).toEqual(['cover'])
		expect(JSON.stringify(coverWrite.data.cover)).toContain(cover.url)
		expect(await client.updateProject(PROJECT_ID, { name: ' 修改项目 ', cover: null, managers: [], archived: true })).toMatchObject({ errCode: 0 })
		expect(projects().update).toHaveBeenLastCalledWith(expect.objectContaining({ data: { name: '修改项目', cover: null } }))
		expect(await client.toggleArchive(PROJECT_ID, true)).toMatchObject({ errCode: 0, data: { archived: true } })
		expect(projects().update).toHaveBeenLastCalledWith(expect.objectContaining({ data: { archived: true, archived_date: expect.any(Number) } }))
		expect(await client.toggleArchive(PROJECT_ID, false)).toMatchObject({ errCode: 0, data: { archived: false } })
		expect(projects().update).toHaveBeenCalledTimes(3)
	})

	test('管理员增删指定成员并保护管理员角色', async () => {
		projects().get.mockResolvedValue({ data: [project({ managers: [UID] })] })
		projects().update.mockResolvedValue({ updated: 1 })
		expect(await client.addMember(PROJECT_ID, 'other')).toMatchObject({ errCode: 0 })
		expect(await client.removeMember(PROJECT_ID, 'member')).toMatchObject({ errCode: 0 })
		expect(await client.removeMember(PROJECT_ID, UID)).toMatchObject({ errCode: 'CANNOT_REMOVE_MANAGER' })
		expect(await client.toggleManager(PROJECT_ID, UID, false)).toMatchObject({ errCode: 'CANNOT_CHANGE_SELF' })
		const [add, remove] = projects().update.mock.calls.map(([query]) => JSON.stringify(query.data))
		expect(add).toContain('addToSet')
		expect(add).toContain('other')
		expect(remove).toContain('pull')
		expect(remove).toContain('member')
	})

	test('管理员读取旧邀请码并可重新签发生效期', async () => {
		const entry = project({ managers: [UID] })
		projects().get.mockResolvedValueOnce({ data: [entry] }).mockResolvedValueOnce({ data: [entry] }).mockResolvedValueOnce({ data: [] })
		projects().update.mockResolvedValue({ updated: 1 })
		expect(await client.getInviteCode(PROJECT_ID)).toEqual({ errCode: 0, data: { code: CODE, expiresAt: entry.invite_code_expires } })
		const result = await client.regenerateInviteCode(PROJECT_ID)
		expect(result).toMatchObject({ errCode: 0, data: { code: expect.stringMatching(/^[A-Z0-9]{6}$/), expiresAt: expect.any(Number) } })
		expect(projects().update).toHaveBeenCalledWith(expect.objectContaining({ data: { invite_code: result.data.code, invite_code_expires: result.data.expiresAt } }))
	})

	test('预览只返回显示字段并拒绝失效、归档和重码', async () => {
		projects().get.mockResolvedValueOnce({ data: [project({ members: [UID] })] })
			.mockResolvedValueOnce({ data: [project({ archived: true })] })
			.mockResolvedValueOnce({ data: [project({ invite_code_expires: Date.now() - 1 })] })
			.mockResolvedValueOnce({ data: [project(), project({ _id: 'other-project' })] })
		expect(await client.getInviteProject(' ab 12cd ')).toEqual({ errCode: 0, data: { _id: PROJECT_ID, name: '测试项目', description: '测试描述', role: 'member' } })
		for (const attempt of [1, 2, 3]) {
			expect(await client.getInviteProject(CODE)).toMatchObject({ errCode: 'INVITE_INVALID' })
		}
		expect(projects().update).not.toHaveBeenCalled()
	})

	test('加入绑定预览的项目，写入只使用 token 对应用户并在数据库检查有效期', async () => {
		const entry = project()
		projects().get.mockResolvedValue({ data: [entry] })
		projects().update.mockResolvedValue({ updated: 1 })
		expect(await client.joinByInviteCode(CODE, 'other-project')).toMatchObject({ errCode: 'INVITE_INVALID' })
		expect(await client.joinByInviteCode(CODE, PROJECT_ID)).toMatchObject({ errCode: 0, data: { _id: PROJECT_ID, role: 'member' } })
		expect(projects().update).toHaveBeenCalledTimes(1)
		const [[query]] = projects().update.mock.calls
		for (const value of [PROJECT_ID, CODE, String(entry.invite_code_expires), 'archived', 'managers', 'members', '$$NOW']) {
			expect(JSON.stringify(query.where)).toContain(value)
		}
		expect(Object.keys(query.data)).toEqual(['members'])
		expect(JSON.stringify(query.data)).toContain(UID)
	})

	test('写入竞争后只对同一有效邀请下已加入的账号返回成功', async () => {
		const entry = project()
		projects().update.mockResolvedValue({ updated: 0 })
		projects().get.mockResolvedValueOnce({ data: [entry] })
			.mockResolvedValueOnce({ data: [{ ...entry, members: [UID] }] })
			.mockResolvedValueOnce({ data: [entry] }).mockResolvedValueOnce({ data: [] })
		expect(await client.joinByInviteCode(CODE, PROJECT_ID)).toMatchObject({ errCode: 0, data: { role: 'member' } })
		expect(await client.joinByInviteCode(CODE, PROJECT_ID)).toMatchObject({ errCode: 'INVITE_INVALID' })
	})

	test('邀请预览和加入共用额度，存储失败时停止查询', async () => {
		let bucket
		limits().get.mockImplementation(() => ({ data: bucket ? [bucket] : [] }))
		limits().add.mockImplementation(({ data }) => {
			bucket = { ...data }
			return { id: data._id }
		})
		limits().update.mockImplementation(({ where }) => {
			expect(where._id).toBe(UID)
			if (!bucket || bucket.attempts >= 8) return { updated: 0 }
			bucket.attempts++
			return { updated: 1 }
		})
		projects().get.mockResolvedValue({ data: [] })
		for (let i = 0; i < 4; i++) {
			expect(await client.getInviteProject(CODE)).toMatchObject({ errCode: 'INVITE_INVALID' })
			expect(await client.joinByInviteCode(CODE, PROJECT_ID)).toMatchObject({ errCode: 'INVITE_INVALID' })
		}
		expect(await client.getInviteProject(CODE)).toMatchObject({ errCode: 'INVITE_RATE_LIMITED' })
		limits().update.mockRejectedValueOnce(new Error('internal database error'))
		expect(await client.getInviteProject(CODE)).toEqual({ errCode: 'INVITE_UNAVAILABLE', errMsg: '邀请码服务暂不可用，请稍后再试' })
		expect(projects().get).toHaveBeenCalledTimes(8)
	})
})
