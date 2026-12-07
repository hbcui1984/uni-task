/**
 * project-co 云对象
 *
 * 功能说明：
 * - 项目管理相关的后端接口
 * - 提供项目成员管理、权限控制、项目增删改查等功能
 *
 * 主要方法：
 * - createProject: 创建项目
 * - getAllUsersWithMemberStatus: 获取所有用户及项目成员状态（成员管理页面用）
 * - getMembersList: 获取项目成员列表
 * - updateProject: 更新项目信息
 * - deleteProject: 删除项目及关联数据
 * - toggleArchive: 归档/取消归档项目
 * - addMember: 添加项目成员
 * - removeMember: 移除项目成员
 * - toggleManager: 设置/取消管理员权限
 * - getInviteCode / regenerateInviteCode: 管理邀请码
 * - getInviteProject / joinByInviteCode: 预览邀请项目、加入项目
 *
 * 权限说明：
 * - 所有接口需要登录（通过 _before 钩子验证 token）
 * - 部分接口需要项目成员权限（checkIsMember）
 * - 部分接口需要项目管理员权限（checkIsManager）
 *
 * @module project-co
 * @see https://uniapp.dcloud.net.cn/uniCloud/cloud-obj
 */
const { randomInt } = require('crypto')
const uniIdCommon = require('uni-id-common')

const db = uniCloud.database()
const dbCmd = db.command

const INVITE_TTL_MS = 48 * 60 * 60 * 1000
const INVITE_ATTEMPT_LIMIT = 8
const INVITE_WINDOW_MS = 15 * 60 * 1000
const INVITE_CODE_PATTERN = /^[A-Z0-9]{6}$/
const MAX_COVER_BYTES = 2 * 1024 * 1024
const inviteProjectFields = {
	_id: true, name: true, description: true, archived: true,
	managers: true, members: true, invite_code: true, invite_code_expires: true
}

function isId(value) {
	return typeof value === 'string' && value.trim().length > 0
}

function isRecord(value) {
	return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function validateProjectText(input, requireName = false) {
	if (!isRecord(input)) return { errCode: 'PARAM_ERROR', errMsg: '项目资料格式不正确' }
	const data = {}
	if (requireName || input.name !== undefined) {
		const name = typeof input.name === 'string' ? input.name.trim() : ''
		if (name.length < 2 || name.length > 50) {
			return { errCode: 'PARAM_ERROR', errMsg: '项目名称长度需为2至50个字符' }
		}
		data.name = name
	}
	if (input.description !== undefined) {
		if (typeof input.description !== 'string' || input.description.trim().length > 500) {
			return { errCode: 'PARAM_ERROR', errMsg: '项目描述需为不超过500个字符的文本' }
		}
		data.description = input.description.trim()
	}
	return { data }
}

function validateCover(cover) {
	if (!isRecord(cover) || !isId(cover.url) || !isId(cover.name)) return null
	const url = cover.url.trim()
	const name = cover.name.trim()
	const { size } = cover
	if (!Number.isSafeInteger(size) || size < 0 || size > MAX_COVER_BYTES) return null
	if (!/^(https|cloud):\/\/\S+$/i.test(url)) return null
	try {
		const parsed = new URL(url)
		if (!parsed.hostname || parsed.username || parsed.password || !parsed.pathname || parsed.pathname === '/') return null
		return { url, name, size }
	} catch (e) {
		return null
	}
}

function managerFilter(projectId, uid) {
	// 从读取到写入之间角色可能变化，更新时以当前管理员名单为准。
	return { _id: projectId, managers: dbCmd.all([uid]) }
}

function projectRole(project, uid) {
	if (Array.isArray(project.managers) && project.managers.includes(uid)) return 'manager'
	if (Array.isArray(project.members) && project.members.includes(uid)) return 'member'
	return ''
}

function invalidInvite() {
	return { errCode: 'INVITE_INVALID', errMsg: '邀请码无效或已过期' }
}

function unavailableInvite() {
	return { errCode: 'INVITE_UNAVAILABLE', errMsg: '邀请码服务暂不可用，请稍后再试' }
}

function inviteResult(project, role) {
	// 邀请响应只返回项目展示字段和请求人在项目中的角色。
	const data = { _id: project._id, name: project.name, role }
	if (typeof project.description === 'string') data.description = project.description
	return { errCode: 0, data }
}

function activeInvite(code) {
	return { invite_code: code, archived: dbCmd.in([false, null]) }
}

async function generateInviteCode() {
	for (let attempt = 0; attempt < 5; attempt++) {
		const code = randomInt(36 ** 6).toString(36).padStart(6, '0').toUpperCase()
		const { data } = await db.collection('opendb-projects').where({ invite_code: code }).field({ _id: true }).limit(1).get()
		if (data.length === 0) return code
	}
	throw new Error('未能生成可用的邀请码')
}

async function findInviteProject(code) {
	const { data } = await db.collection('opendb-projects').where({
		...activeInvite(code), invite_code_expires: dbCmd.gt(Date.now())
	}).field(inviteProjectFields).limit(2).get()
	// 同时有效的重码不能用于选择项目。
	if (data.length !== 1) return null
	const project = data[0]
	if (!isId(project._id) || typeof project.name !== 'string' || project.invite_code !== code) return null
	if (project.archived != null && project.archived !== false) return null
	if (!Number.isSafeInteger(project.invite_code_expires) || project.invite_code_expires <= Date.now()) return null
	return project
}

async function consumeInviteAttempt(uid) {
	// 用 uid 作为记录的唯一 _id，预览和加入共用额度。
	const limits = db.collection('project-invite-rate-limits')
	const now = Date.now()
	const consume = async () => {
		const { updated } = await limits.where({
			_id: uid, window_end: dbCmd.gt(now), attempts: dbCmd.lt(INVITE_ATTEMPT_LIMIT)
		}).update({ attempts: dbCmd.inc(1) })
		return updated === 1
	}
	if (await consume()) return true

	const nextWindow = { window_end: now + INVITE_WINDOW_MS, attempts: 1 }
	const readBucket = async () => {
		const { data } = await limits.doc(uid).field({ window_end: true, attempts: true }).get()
		return data[0]
	}
	let bucket = await readBucket()
	if (!bucket) {
		try {
			const { id } = await limits.add({ _id: uid, ...nextWindow })
			if (id === uid) return true
			throw new Error('未确认邀请码额度写入')
		} catch (e) {
			// 并发首次请求只有一个能建档，其余请求仍须原子扣减。
			bucket = await readBucket()
			if (!bucket) throw e
		}
	}
	if (bucket.window_end <= now) {
		const { updated } = await limits.where({ _id: uid, window_end: dbCmd.lte(now) }).update(nextWindow)
		if (updated === 1) return true
	} else if (bucket.attempts >= INVITE_ATTEMPT_LIMIT) {
		return false
	}
	return consume()
}

async function joinInviteProject(project, code, uid) {
	const agg = dbCmd.aggregate
	// 支付宝云 SDK 会把 JS Date 编码为字符串，在数据库内构造日期并比较写入时的时间。
	const now = agg.subtract(['$$NOW', agg.dateFromString({ dateString: '1970-01-01T00:00:00.000Z' })])
	let current = project
	for (let attempt = 0; attempt < 2; attempt++) {
		const membersWereNull = current.members === null
		// 写入和邀请复核在同一条更新完成，避免使用查码之后已变更的项目状态。
		const { updated } = await db.collection('opendb-projects').where(dbCmd.and([
			{
				...activeInvite(code),
				_id: project._id,
				invite_code_expires: project.invite_code_expires,
				managers: dbCmd.nin([uid]),
				members: membersWereNull ? dbCmd.eq(null) : dbCmd.nin([uid])
			},
			dbCmd.expr(agg.gt(['$invite_code_expires', now]))
		])).update({ members: membersWereNull ? dbCmd.set([uid]) : dbCmd.addToSet(uid) })
		if (updated === 1) return inviteResult(current, 'member')
		if (updated !== 0) throw new Error('未确认项目成员写入')

		current = await findInviteProject(code)
		if (!current || current._id !== project._id || current.invite_code_expires !== project.invite_code_expires) {
			return invalidInvite()
		}
		const role = projectRole(current, uid)
		if (role) return inviteResult(current, role)
		// 仅在另一请求先初始化旧的 null 名单时重试追加。缺失字段由 addToSet 自动创建。
		if (!membersWereNull || !Array.isArray(current.members)) break
	}
	return invalidInvite()
}

async function useInvite(uid, rawCode, expectedProjectId) {
	const code = typeof rawCode === 'string' && rawCode.length <= 64 ? rawCode.replace(/\s+/g, '') : ''
	if (!/^[A-Za-z0-9]{6}$/.test(code)) return { errCode: 'PARAM_ERROR', errMsg: '请输入6位邀请码' }
	const inviteCode = code.toUpperCase()

	try {
		if (!await consumeInviteAttempt(uid)) {
			return { errCode: 'INVITE_RATE_LIMITED', errMsg: '邀请码尝试次数过多，请稍后再试' }
		}
		const project = await findInviteProject(inviteCode)
		if (!project || (expectedProjectId !== undefined && project._id !== expectedProjectId)) return invalidInvite()
		const role = projectRole(project, uid)
		if (expectedProjectId !== undefined && !role) return await joinInviteProject(project, inviteCode, uid)
		return inviteResult(project, role)
	} catch (e) {
		return unavailableInvite()
	}
}

/**
 * 检查用户是否是项目成员（成员或管理员）
 * @param {string} projectId 项目ID
 * @param {string} uid 用户ID
 */
async function checkIsMember(projectId, uid) {
	const project = await db.collection('opendb-projects').doc(projectId).get()
	if (!project.data || project.data.length === 0) {
		return { success: false, error: '项目不存在' }
	}
	const projectData = project.data[0]
	const isMember = Boolean(projectRole(projectData, uid))
	return { success: isMember, project: projectData, error: isMember ? null : '您不是该项目成员' }
}

/**
 * 检查用户是否是项目管理员
 * @param {string} projectId 项目ID
 * @param {string} uid 用户ID
 */
async function checkIsManager(projectId, uid) {
	const project = await db.collection('opendb-projects').doc(projectId).get()
	if (!project.data || project.data.length === 0) {
		return { success: false, error: '项目不存在' }
	}
	const projectData = project.data[0]
	const isManager = projectRole(projectData, uid) === 'manager'
	return { success: isManager, project: projectData, error: isManager ? null : '仅项目管理员可执行此操作' }
}

module.exports = {
	/**
	 * 前置钩子 - 验证用户登录状态
	 *
	 * 功能说明：
	 * - 验证客户端传递的 token 是否有效
	 * - 解析 token 获取用户 ID 存储到 this.userInfo
	 * - token 无效时抛出异常阻止后续方法执行
	 *
	 * @throws {Object} TOKEN_INVALID - token 缺失或无效
	 */
	_before: async function() {
		const clientInfo = this.getClientInfo()
		this.uniIdCommon = uniIdCommon.createInstance({ clientInfo })

		const token = this.getUniIdToken()
		if (!token) {
			throw { errCode: 'TOKEN_INVALID', errMsg: '缺少token' }
		}

		const payload = await this.uniIdCommon.checkToken(token)
		if (payload.errCode) {
			throw { errCode: payload.errCode, errMsg: payload.errMsg || '无效的token' }
		}
		if (!isId(payload.uid)) {
			throw { errCode: 'TOKEN_INVALID', errMsg: '无效的token' }
		}

		this.userInfo = { uid: payload.uid }
	},

	async createProject(input) {
		const validated = validateProjectText(input, true)
		if (validated.errCode) return validated
		try {
			const code = await generateInviteCode()
			const now = Date.now()
			const { id } = await db.collection('opendb-projects').add({
				...validated.data,
				managers: [this.userInfo.uid],
				members: [],
				create_time: now,
				archived: false,
				invite_code: code,
				invite_code_expires: now + INVITE_TTL_MS
			})
			if (!isId(id)) throw new Error('未确认项目创建')
			return { errCode: 0, id }
		} catch (e) {
			return { errCode: 'CREATE_FAILED', errMsg: '项目创建失败，请稍后再试' }
		}
	},

	async getInviteCode(projectId) {
		if (!isId(projectId)) return { errCode: 'PARAM_ERROR', errMsg: '项目ID不能为空' }
		try {
			const check = await checkIsManager(projectId, this.userInfo.uid)
			if (!check.success) return { errCode: 'PERMISSION_DENIED', errMsg: check.error }
			const { invite_code: code, invite_code_expires: expiresAt } = check.project
			const valid = typeof code === 'string' && INVITE_CODE_PATTERN.test(code) &&
				Number.isSafeInteger(expiresAt) && expiresAt > Date.now()
			return { errCode: 0, data: valid ? { code, expiresAt } : { code: '', expiresAt: null } }
		} catch (e) {
			return unavailableInvite()
		}
	},

	async regenerateInviteCode(projectId) {
		if (!isId(projectId)) return { errCode: 'PARAM_ERROR', errMsg: '项目ID不能为空' }
		const uid = this.userInfo.uid
		const archived = { errCode: 'PROJECT_ARCHIVED', errMsg: '已归档项目不能生成邀请码' }
		try {
			const check = await checkIsManager(projectId, uid)
			if (!check.success) return { errCode: 'PERMISSION_DENIED', errMsg: check.error }
			if (check.project.archived) return archived
			const code = await generateInviteCode()
			const expiresAt = Date.now() + INVITE_TTL_MS
			// 匹配原邀请码和到期时间，避免覆盖其他管理员刚签发的新码。
			const { updated } = await db.collection('opendb-projects').where({
				...managerFilter(projectId, uid),
				archived: dbCmd.in([false, null]),
				invite_code: dbCmd.eq(check.project.invite_code ?? null),
				invite_code_expires: dbCmd.eq(check.project.invite_code_expires ?? null)
			}).update({ invite_code: code, invite_code_expires: expiresAt })
			if (updated === 1) return { errCode: 0, data: { code, expiresAt } }
			if (updated === 0) {
				const current = await checkIsManager(projectId, uid)
				if (!current.success) return { errCode: 'PERMISSION_DENIED', errMsg: current.error }
				if (current.project.archived) return archived
				return { errCode: 'INVITE_UNAVAILABLE', errMsg: '邀请码已变更，请刷新后重试' }
			}
			return unavailableInvite()
		} catch (e) {
			return unavailableInvite()
		}
	},

	async getInviteProject(code) {
		return useInvite(this.userInfo.uid, code)
	},

	async joinByInviteCode(code, expectedProjectId) {
		if (!isId(expectedProjectId)) return { errCode: 'PARAM_ERROR', errMsg: '项目ID不能为空' }
		return useInvite(this.userInfo.uid, code, expectedProjectId)
	},

	/**
	 * 获取所有用户及其在项目中的成员状态
	 *
	 * 功能说明：
	 * - 用于成员管理页面，展示所有用户并标记其项目角色
	 * - 返回用户列表，每个用户包含是否已加入项目、角色信息
	 *
	 * @param {string} pid - 项目ID
	 * @returns {Object} 返回结果
	 * @returns {string[]} returns.members - 普通成员ID数组
	 * @returns {Array} returns.userList - 用户列表，包含 _id, nickname, join_project, role_in_project
	 * @throws {Object} PERMISSION_DENIED - 非项目管理员无权访问
	 */
	async getAllUsersWithMemberStatus(pid) {
		if (!isId(pid)) {
			return { errCode: 'PARAM_IS_NULL', errMsg: '参数不能为空' }
		}

		// 检查管理员权限（只有管理员才能管理成员）
		const check = await checkIsManager(pid, this.userInfo.uid)
		if (!check.success) {
			return { errCode: 'PERMISSION_DENIED', errMsg: check.error }
		}

		const projectData = check.project
		const members = projectData.members || []
		const managers = projectData.managers || []

		// 获取所有用户
		const users = await db.collection('uni-id-users').field({
			_id: true,
			nickname: true
		}).get()

		if (!users.data || users.data.length === 0) {
			return { members: [], userList: [] }
		}

		// 为每个用户标记是否加入项目及角色
		const userList = users.data.map(user => {
			const isManager = managers.includes(user._id)
			const isMember = members.includes(user._id)
			return {
				...user,
				join_project: isManager || isMember,
				role_in_project: isManager ? '管理员' : (isMember ? '成员' : null)
			}
		})

		return {
			members,
			userList
		}
	},

	/**
	 * 获取项目成员列表
	 *
	 * 功能说明：
	 * - 获取项目所有成员（包括普通成员和管理员）
	 * - 返回成员的基本信息（ID、昵称、头像）
	 * - 按昵称排序
	 *
	 * @param {string} pid - 项目ID
	 * @returns {Array} 成员列表，包含 _id, nickname, avatar
	 * @throws {Object} PERMISSION_DENIED - 非项目成员无权访问
	 */
	async getMembersList(pid) {
		if (!isId(pid)) {
			return { errCode: 'PARAM_IS_NULL', errMsg: '参数不能为空' }
		}

		// 检查权限
		const check = await checkIsMember(pid, this.userInfo.uid)
		if (!check.success) {
			return { errCode: 'PERMISSION_DENIED', errMsg: check.error }
		}

		const projectData = check.project
		const members = projectData.members || []
		const managers = projectData.managers || []

		if (members.length === 0 && managers.length === 0) {
			return []
		}

		const users = await db.collection('uni-id-users').where({
			_id: dbCmd.in([...new Set([...members, ...managers])])
		}).field({
			_id: true,
			nickname: true,
			// 兼容支付宝云 SDK，使用顶层字段投影。
			avatar_file: true,
			avatar: true
		}).orderBy('nickname', 'asc').get()

		return users.data.map(({ _id, nickname, avatar_file, avatar }) => {
			const fileUrl = typeof avatar_file?.url === 'string' ? avatar_file.url.trim() : ''
			const legacyUrl = typeof avatar === 'string' ? avatar.trim() : ''
			return { _id, nickname, avatar: fileUrl || legacyUrl }
		})
	},

	/**
	 * 更新项目信息
	 *
	 * 功能说明：
	 * - 更新项目的基本信息
	 * - 仅允许更新指定字段：name, description, cover
	 *
	 * @param {string} projectId - 项目ID
	 * @param {Object} data - 更新数据
	 * @param {string} [data.name] - 项目名称
	 * @param {string} [data.description] - 项目描述
	 * @param {Object|null} [data.cover] - 项目封面
	 * @returns {Object} { errCode: 0, errMsg: '更新成功' }
	 * @throws {Object} PERMISSION_DENIED - 非项目管理员无权操作
	 */
	async updateProject(projectId, data) {
		if (!isId(projectId)) {
			return { errCode: 'PARAM_ERROR', errMsg: '项目ID不能为空' }
		}

		// 检查管理员权限
		const uid = this.userInfo.uid
		const check = await checkIsManager(projectId, uid)
		if (!check.success) {
			return { errCode: 'PERMISSION_DENIED', errMsg: check.error }
		}

		const validated = validateProjectText(data)
		if (validated.errCode) return validated
		const updateData = validated.data
		if (data.cover !== undefined) {
			if (data.cover === null) {
				updateData.cover = null
			} else {
				const cover = validateCover(data.cover)
				if (!cover) return { errCode: 'PARAM_ERROR', errMsg: '封面文件信息无效或大小超过2MB' }
				updateData.cover = dbCmd.set(cover)
			}
		}

		if (Object.keys(updateData).length === 0) {
			return { errCode: 'PARAM_ERROR', errMsg: '没有可更新的字段' }
		}

		try {
			const { updated } = await db.collection('opendb-projects').where(managerFilter(projectId, uid)).update(updateData)
			if (updated === 0) {
				// 相同值也可能返回 0，保留这种情况下的成功响应。
				const current = await checkIsManager(projectId, uid)
				if (!current.success) return { errCode: 'PERMISSION_DENIED', errMsg: current.error }
			} else if (updated !== 1) {
				throw new Error('未确认项目更新')
			}
			return { errCode: 0, errMsg: '更新成功' }
		} catch (e) {
			return { errCode: 'UPDATE_FAILED', errMsg: e.message }
		}
	},

	/**
	 * 删除项目
	 *
	 * 功能说明：
	 * - 删除项目及其所有关联数据
	 * - 关联数据包括：任务(opendb-task)、分组(task-group)、日志(opendb-task-logs)
	 * - 此操作不可恢复
	 *
	 * @param {string} projectId - 项目ID
	 * @returns {Object} { errCode: 0, errMsg: '项目已删除' }
	 * @throws {Object} PERMISSION_DENIED - 非项目管理员无权操作
	 */
	async deleteProject(projectId) {
		if (!isId(projectId)) {
			return { errCode: 'PARAM_ERROR', errMsg: '项目ID不能为空' }
		}

		// 检查管理员权限
		const check = await checkIsManager(projectId, this.userInfo.uid)
		if (!check.success) {
			return { errCode: 'PERMISSION_DENIED', errMsg: check.error }
		}

		try {
			// 删除项目下的所有任务
			await db.collection('opendb-task').where({
				project_id: projectId
			}).remove()

			// 删除项目下的所有分组
			await db.collection('task-group').where({
				project_id: projectId
			}).remove()

			// 删除项目下的所有日志
			await db.collection('opendb-task-logs').where({
				project_id: projectId
			}).remove()

			// 删除项目本身
			await db.collection('opendb-projects').doc(projectId).remove()

			return { errCode: 0, errMsg: '项目已删除' }
		} catch (e) {
			return { errCode: 'DELETE_FAILED', errMsg: e.message }
		}
	},

	/**
	 * 归档/取消归档项目
	 *
	 * 功能说明：
	 * - 切换项目的归档状态
	 * - 归档后项目从活跃列表中隐藏，但数据保留
	 * - 可随时取消归档恢复到活跃状态
	 *
	 * @param {string} projectId - 项目ID
	 * @param {boolean} [archived] - 要设置的归档状态，省略时反转当前状态
	 * @returns {Object} { errCode: 0, errMsg: '...', data: { archived: boolean } }
	 * @throws {Object} PERMISSION_DENIED - 非项目管理员无权操作
	 */
	async toggleArchive(projectId, archived) {
		if (!isId(projectId)) {
			return { errCode: 'PARAM_ERROR', errMsg: '项目ID不能为空' }
		}
		if (archived !== undefined && typeof archived !== 'boolean') {
			return { errCode: 'PARAM_ERROR', errMsg: '归档状态无效' }
		}

		// 检查管理员权限
		const uid = this.userInfo.uid
		const check = await checkIsManager(projectId, uid)
		if (!check.success) {
			return { errCode: 'PERMISSION_DENIED', errMsg: check.error }
		}

		const isCurrentlyArchived = check.project.archived === true
		const newArchivedState = archived ?? !isCurrentlyArchived
		const result = {
			errCode: 0,
			errMsg: newArchivedState ? '项目已归档' : '已取消归档',
			data: { archived: newArchivedState }
		}
		if (newArchivedState === isCurrentlyArchived) return result

		try {
			const { updated } = await db.collection('opendb-projects').where({
				...managerFilter(projectId, uid),
				archived: isCurrentlyArchived ? true : dbCmd.in([false, null])
			}).update({
				archived: newArchivedState,
				archived_date: newArchivedState ? Date.now() : null
			})
			if (updated !== 1) throw new Error('归档状态或权限已变更，请刷新后重试')
			return result
		} catch (e) {
			return { errCode: 'UPDATE_FAILED', errMsg: e.message }
		}
	},

	/**
	 * 添加项目成员
	 *
	 * 功能说明：
	 * - 将用户添加为项目的普通成员
	 * - 已是成员或管理员的用户不能重复添加
	 *
	 * @param {string} projectId - 项目ID
	 * @param {string} userId - 要添加的用户ID
	 * @returns {Object} { errCode: 0, errMsg: '成员添加成功' }
	 * @throws {Object} PERMISSION_DENIED - 非项目管理员无权操作
	 * @throws {Object} ALREADY_MEMBER - 用户已是项目成员
	 */
	async addMember(projectId, userId) {
		if (!isId(projectId) || !isId(userId)) {
			return { errCode: 'PARAM_ERROR', errMsg: '参数不完整' }
		}

		// 检查管理员权限
		const uid = this.userInfo.uid
		const check = await checkIsManager(projectId, uid)
		if (!check.success) {
			return { errCode: 'PERMISSION_DENIED', errMsg: check.error }
		}

		// 检查用户是否已经是成员
		if (projectRole(check.project, userId)) {
			return { errCode: 'ALREADY_MEMBER', errMsg: '该用户已经是项目成员' }
		}

		try {
			const membersWereNull = check.project.members === null
			const { updated } = await db.collection('opendb-projects').where(dbCmd.and([
				managerFilter(projectId, uid),
				{
					managers: dbCmd.nin([userId]),
					members: membersWereNull ? dbCmd.eq(null) : dbCmd.nin([userId])
				}
			])).update({ members: membersWereNull ? dbCmd.set([userId]) : dbCmd.addToSet(userId) })
			if (updated !== 1) throw new Error('项目成员或权限已变更，请刷新后重试')
			return { errCode: 0, errMsg: '成员添加成功' }
		} catch (e) {
			return { errCode: 'ADD_FAILED', errMsg: e.message }
		}
	},

	/**
	 * 移除项目成员
	 *
	 * 功能说明：
	 * - 从项目中移除普通成员
	 * - 管理员不能被移除（需先取消管理员权限）
	 *
	 * @param {string} projectId - 项目ID
	 * @param {string} userId - 要移除的用户ID
	 * @returns {Object} { errCode: 0, errMsg: '成员已移除' }
	 * @throws {Object} PERMISSION_DENIED - 非项目管理员无权操作
	 * @throws {Object} CANNOT_REMOVE_MANAGER - 不能移除管理员
	 */
	async removeMember(projectId, userId) {
		if (!isId(projectId) || !isId(userId)) {
			return { errCode: 'PARAM_ERROR', errMsg: '参数不完整' }
		}

		// 检查管理员权限
		const uid = this.userInfo.uid
		const check = await checkIsManager(projectId, uid)
		if (!check.success) {
			return { errCode: 'PERMISSION_DENIED', errMsg: check.error }
		}

		// 不能移除管理员
		const role = projectRole(check.project, userId)
		if (role === 'manager') {
			return { errCode: 'CANNOT_REMOVE_MANAGER', errMsg: '不能移除项目管理员' }
		}
		if (role !== 'member') return { errCode: 'NOT_MEMBER', errMsg: '该用户不是项目成员' }

		try {
			const { updated } = await db.collection('opendb-projects').where(dbCmd.and([
				managerFilter(projectId, uid),
				{ managers: dbCmd.nin([userId]), members: dbCmd.all([userId]) }
			])).update({ members: dbCmd.pull(userId) })
			if (updated !== 1) throw new Error('项目成员或权限已变更，请刷新后重试')
			return { errCode: 0, errMsg: '成员已移除' }
		} catch (e) {
			return { errCode: 'REMOVE_FAILED', errMsg: e.message }
		}
	},

	/**
	 * 设置/取消管理员权限
	 *
	 * 功能说明：
	 * - 将普通成员提升为管理员，或将管理员降级为普通成员
	 * - 不能更改自己的管理员权限
	 * - 设为管理员时自动从普通成员列表移除
	 * - 取消管理员时自动添加到普通成员列表
	 *
	 * @param {string} projectId - 项目ID
	 * @param {string} userId - 目标用户ID
	 * @param {boolean} isManager - true: 设为管理员, false: 取消管理员
	 * @returns {Object} { errCode: 0, errMsg: '已设为管理员' | '已取消管理员' }
	 * @throws {Object} PERMISSION_DENIED - 非项目管理员无权操作
	 * @throws {Object} CANNOT_CHANGE_SELF - 不能更改自己的权限
	 */
	async toggleManager(projectId, userId, isManager) {
		if (!isId(projectId) || !isId(userId) || typeof isManager !== 'boolean') {
			return { errCode: 'PARAM_ERROR', errMsg: '参数不完整' }
		}

		// 检查管理员权限
		const uid = this.userInfo.uid
		const check = await checkIsManager(projectId, uid)
		if (!check.success) {
			return { errCode: 'PERMISSION_DENIED', errMsg: check.error }
		}

		// 不能操作自己
		if (userId === uid) {
			return { errCode: 'CANNOT_CHANGE_SELF', errMsg: '不能更改自己的管理员权限' }
		}

		const role = projectRole(check.project, userId)
		if (isManager && role === 'manager') return { errCode: 'ALREADY_MANAGER', errMsg: '该用户已经是项目管理员' }
		if (isManager && role !== 'member') return { errCode: 'NOT_MEMBER', errMsg: '该用户不是项目成员' }
		if (!isManager && role !== 'manager') return { errCode: 'NOT_MANAGER', errMsg: '该用户不是项目管理员' }

		try {
			const projects = db.collection('opendb-projects')
			let result
			if (isManager) {
				result = await projects.where(dbCmd.and([
					managerFilter(projectId, uid),
					{ managers: dbCmd.nin([userId]), members: dbCmd.all([userId]) }
				])).update({
					managers: dbCmd.addToSet(userId),
					members: dbCmd.pull(userId)
				})
			} else {
				const membersWereNull = check.project.members === null
				const where = { _id: projectId, managers: dbCmd.all([uid, userId]) }
				if (membersWereNull) where.members = dbCmd.eq(null)
				result = await projects.where(where).update({
					managers: dbCmd.pull(userId),
					members: membersWereNull ? dbCmd.set([userId]) : dbCmd.addToSet(userId)
				})
			}
			if (result.updated !== 1) throw new Error('项目成员或权限已变更，请刷新后重试')
			return { errCode: 0, errMsg: isManager ? '已设为管理员' : '已取消管理员' }
		} catch (e) {
			return { errCode: 'UPDATE_FAILED', errMsg: e.message }
		}
	}
}
