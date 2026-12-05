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
