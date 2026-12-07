// 在 JQL 触发器统一拒绝项目表写入，由项目云对象校验角色和写入字段。
function rejectProjectWrite() {
	throw new Error('请通过项目云对象修改项目')
}

module.exports = {
	trigger: {
		beforeCreate: rejectProjectWrite,
		beforeUpdate: rejectProjectWrite,
		beforeDelete: rejectProjectWrite
	}
}
