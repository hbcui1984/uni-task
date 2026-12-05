function serverOnly() {
	throw new Error('邀请码限流记录仅供服务端使用')
}

module.exports = {
	trigger: {
		beforeRead: serverOnly,
		beforeCount: serverOnly,
		beforeCreate: serverOnly,
		beforeUpdate: serverOnly,
		beforeDelete: serverOnly
	}
}
