import type { Module } from 'vuex'
import type { ClientDbResult } from '@/common/project-api'
import { mutations, type UserInfo } from '@/uni_modules/uni-id-pages/common/store'

export default {
	namespaced: true,
	state: {},
	mutations: {},
	actions: {
		async getUserInfo(): Promise<UserInfo | undefined> {
			const db = uniCloud.database()
			const { result }: ClientDbResult<{ data: UserInfo[] }> = await db
				.collection('uni-id-users')
				.where('_id==$cloudEnv_uid')
				.field('username,nickname,mobile,email,role,permission')
				.get()

			const [userInfo] = result.data
			// 资料沿用 uni-id-pages 的合并和持久化逻辑，与登录页共享同一份状态。
			mutations.setUserInfo(userInfo)
			return userInfo
		}
	}
} satisfies Module<Record<string, never>, unknown>
