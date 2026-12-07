<!--
 * 项目成员管理页面
 *
 * 功能说明：
 * - 查看项目所有成员列表
 * - 小团队场景下由管理员直接添加成员，邀请码入口暂不开放
 * - 管理员可设置/取消其他成员的管理员权限
 * - 管理员可移除项目成员
 * - 支持成员搜索
 *
 * 路由：/pages/opendb-projects/member?id={projectId}
 * 权限：仅项目管理员可访问完整功能
-->
<template>
	<view class="page-container" :style="skinStyle">
		<!-- 自定义导航栏 -->
		<CustomNavBar :title="projectName" subtitle="项目成员管理" />

		<!-- 搜索栏和统计 -->
		<view class="search-section">
			<!-- 统计信息卡片 -->
			<view class="stats-card">
				<view class="stat-item">
					<text class="stat-label">总用户</text>
					<text class="stat-value">{{ users.length }}</text>
				</view>
				<view class="stat-divider"></view>
				<view class="stat-item">
					<text class="stat-label">已加入</text>
					<text class="stat-value primary">{{ joinedCount }}</text>
				</view>
			</view>

			<!-- 搜索框 -->
			<view class="search-box">
				<text class="search-icon">🔍</text>
				<input
					class="search-input"
					v-model="searchKeyword"
					placeholder="搜索成员名称"
					placeholder-class="search-placeholder"
				/>
				<text v-if="searchKeyword" class="clear-icon" @click="searchKeyword = ''">✕</text>
			</view>
		</view>

		<!-- 成员列表 -->
		<view class="member-list">
			<view
				v-for="(item, index) in filteredUsers"
				:key="item._id"
				class="member-card"
				:class="{ 'member-active': item.join_project }"
			>
				<!-- 用户头像和信息 -->
				<view class="member-main">
					<view class="member-avatar">
						<text class="avatar-text">{{ getAvatarText(item.nickname ?? '') }}</text>
					</view>
					<view class="member-info">
						<view class="member-name-row">
							<text class="member-name">{{ item.nickname }}</text>
							<view v-if="item.role_in_project" class="role-badge" :class="getRoleBadgeClass(item.role_in_project)">
								<text class="role-text">{{ item.role_in_project }}</text>
							</view>
						</view>
						<text class="member-id">ID: {{ item._id.slice(-8) }}</text>
					</view>
				</view>

				<!-- 开关 -->
				<view class="member-action">
					<switch
						:checked="item.join_project"
						:disabled="item.role_in_project === '管理员' || changingMembers[item._id]"
						@change="switchChange($event, item._id)"
						:color="skin.primary"
						class="member-switch"
					/>
				</view>
			</view>

			<!-- 空状态 -->
			<view v-if="filteredUsers.length === 0" class="empty-state">
				<text class="empty-icon">👥</text>
				<text class="empty-text">{{ searchKeyword ? '未找到匹配的成员' : '暂无用户数据' }}</text>
			</view>
		</view>

	</view>
</template>

<script lang="ts">
	import { defineComponent } from 'vue'
	import CustomNavBar from '@/components/CustomNavBar/CustomNavBar.vue'
	import { getAvatarText } from '@/utils/task'
	import type { ProjectApi, ProjectMemberRow } from '@/common/project-api'
	import type { ValueEvent } from '@/common/task-types'

	export default defineComponent({
		components: {
			CustomNavBar
		},
		data() {
			return {
				users: [] as ProjectMemberRow[],
				changingMembers: {} as Partial<Record<string, boolean>>,
				project_id: '',
				projectName: '',
				searchKeyword: '',
				inviteCode: '',
				inviteCodeExpires: null as number | null
			}
		},
		computed: {
			// 过滤后的用户列表
			filteredUsers() {
				if (!this.searchKeyword) return this.users
				const keyword = this.searchKeyword.toLowerCase()
				return this.users.filter(user =>
					user.nickname && user.nickname.toLowerCase().includes(keyword)
				)
			},
			// 已加入项目的人数（管理员 + 成员）
			joinedCount() {
				return this.users.filter(u => u.join_project).length
			},
			// 预留：后续若恢复邀请码入口，继续沿用当前 H5/小程序文案输出。
			inviteLink() {
				if (!this.inviteCode) return ''
				// #ifdef H5
				return `${window.location.origin}/pages/opendb-projects/join?code=${this.inviteCode}`
				// #endif
				// #ifndef H5
				return `邀请码：${this.inviteCode}`
				// #endif
			}
		},
		onLoad(e) {
			this.project_id = e.id ?? ''
			this.projectName = e.name ? decodeURIComponent(e.name) : '项目'
		},
		onReady() {
			this.loadData()
		},
		methods: {
			// 加载数据
			async loadData() {
				try {
					const projectCo: ProjectApi = uniCloud.importObject('project-co')
					const result = await projectCo.getAllUsersWithMemberStatus(this.project_id)
					if (result.errCode) {
						throw new Error(result.errMsg || '加载失败')
					}
					this.users = result.userList || []
				} catch (e) {
					console.error("加载数据失败:", e)
					uni.showToast({
						title: e.message || '加载失败',
						icon: 'none'
					})
				}
			},

			// 单行乐观更新，等待云端时锁定该开关，失败时恢复勾选和角色。
			async switchChange(e: Event | ValueEvent<boolean>, uid: string) {
				if (!('detail' in e)) return
				const isChecked = e.detail.value
				const user = this.users.find(u => u._id === uid)
				if (!user || user.role_in_project === '管理员' || this.changingMembers[uid]) return

				const { join_project, role_in_project } = user
				this.changingMembers[uid] = true
				user.join_project = isChecked
				user.role_in_project = isChecked ? '成员' : null
				try {
					const projectCo: ProjectApi = uniCloud.importObject('project-co', { customUI: true })
					const result = isChecked
						? await projectCo.addMember(this.project_id, uid)
						: await projectCo.removeMember(this.project_id, uid)
					if (result.errCode !== 0) throw new Error(result.errMsg || '操作失败')
					uni.showToast({
						title: isChecked ? '已添加成员' : '已移除成员',
						icon: 'success',
						duration: 1500
					})
					this.getOpenerEventChannel().emit('refreshData')
				} catch (err) {
					user.join_project = join_project
					user.role_in_project = role_in_project
					uni.showToast({
						title: err.errMsg || err.message || '操作失败',
						icon: 'none'
					})
				} finally {
					delete this.changingMembers[uid]
				}
			},

			// 获取头像文字
			getAvatarText,

			// 获取角色徽章样式类
			getRoleBadgeClass(role: NonNullable<ProjectMemberRow['role_in_project']>) {
				return role === '管理员' ? 'role-badge-admin' : 'role-badge-member'
			},

			// 预留：小团队场景以管理员直接加成员为主，邀请码入口暂不开放。
			showInvitePopup() {
				this.loadInviteCode()
				uni.showToast({
					title: '暂未开放邀请码邀请',
					icon: 'none'
				})
			},

			// 预留：邀请码弹窗关闭逻辑，当前未开放入口。
			closeInvitePopup() {
				return
			},

			// 预留：后续若开放自助加入项目，可继续复用现有邀请码读取逻辑。
			async loadInviteCode() {
				try {
					const projectCo: ProjectApi = uniCloud.importObject('project-co', { customUI: true })
					const result = await projectCo.getInviteCode(this.project_id)
					if (result.errCode !== 0) throw new Error(result.errMsg || '加载邀请码失败')
					this.inviteCode = result.data.code
					this.inviteCodeExpires = result.data.expiresAt
				} catch (err) {
					this.inviteCode = ''
					this.inviteCodeExpires = null
					uni.showToast({ title: err.errMsg || err.message || '加载邀请码失败', icon: 'none' })
				}
			},

			// 预留：后续若开放自助加入项目，可继续复用现有邀请码生成逻辑。
			async generateInviteCode() {
				try {
					const projectCo: ProjectApi = uniCloud.importObject('project-co', { customUI: true })
					const result = await projectCo.regenerateInviteCode(this.project_id)
					if (result.errCode !== 0) throw new Error(result.errMsg || '生成失败')
					this.inviteCode = result.data.code
					this.inviteCodeExpires = result.data.expiresAt
					uni.showToast({ title: '邀请码生成成功', icon: 'success' })
				} catch (err) {
					uni.showToast({ title: err.errMsg || err.message || '生成失败', icon: 'none' })
				}
			},

			// 预留：邀请码复制逻辑，当前未开放入口。
			copyInviteCode() {
				uni.setClipboardData({
					data: this.inviteCode,
					success: () => {
						uni.showToast({
							title: '邀请码已复制',
							icon: 'success'
						})
					}
				})
			},

			// 预留：邀请链接复制逻辑，当前未开放入口。
			copyInviteLink() {
				uni.setClipboardData({
					data: this.inviteLink,
					success: () => {
						uni.showToast({
							title: '邀请链接已复制',
							icon: 'success'
						})
					}
				})
			}
		}
	})
</script>

<style scoped>
.page-container {
	min-height: 100vh;
	background-color: var(--color-bg-page);
}

/* ===== 内容容器限宽 ===== */
.search-section,
.member-list {
	max-width: 800px;
	margin-left: auto;
	margin-right: auto;
}

/* ===== 搜索栏和统计 ===== */
.search-section {
	padding: var(--spacing-base);
	background-color: var(--color-bg-page);
}

/* 统计信息卡片 */
.stats-card {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: var(--spacing-xl);
	background-color: var(--color-white);
	border-radius: var(--radius-md);
	padding: var(--spacing-sm) var(--spacing-xl);
	margin-bottom: var(--spacing-md);
	box-shadow: var(--shadow-sm);
}

.stat-item {
	display: flex;
	flex-direction: row;
	align-items: center;
	gap: var(--spacing-xs);
}

.stat-label {
	font-size: var(--font-size-sm);
	color: var(--color-text-secondary);
	font-weight: var(--font-weight-medium);
}

.stat-value {
	font-size: var(--font-size-xl);
	font-weight: var(--font-weight-bold);
	color: var(--color-text-primary);
	line-height: 1.2;
}

.stat-value.primary {
	color: var(--color-primary);
}

.stat-divider {
	width: 1px;
	height: 20px;
	background-color: var(--color-border);
}

.search-box {
	display: flex;
	align-items: center;
	background-color: var(--color-white);
	border-radius: var(--radius-lg);
	padding: var(--spacing-sm) var(--spacing-base);
	box-shadow: var(--shadow-sm);
	transition: var(--transition-base);
}

.search-box:focus-within {
	box-shadow: 0 0 0 3px rgba(var(--color-primary-rgb), 0.1);
}

.search-icon {
	font-size: var(--font-size-lg);
	margin-right: var(--spacing-sm);
}

.search-input {
	flex: 1;
	font-size: var(--font-size-base);
	color: var(--color-text-primary);
	border: none;
}

.search-placeholder {
	color: var(--color-text-tertiary);
}

.clear-icon {
	font-size: var(--font-size-lg);
	color: var(--color-text-tertiary);
	padding: 0 var(--spacing-xs);
	cursor: pointer;
}

/* ===== 成员列表 ===== */
.member-list {
	padding: 0 var(--spacing-base) var(--spacing-xxl);
	display: grid;
	grid-template-columns: 1fr;
	gap: var(--spacing-md);
}

/* PC端双列布局 */
@media (min-width: 640px) {
	.member-list {
		grid-template-columns: repeat(2, 1fr);
	}
}

.member-card {
	display: flex;
	align-items: center;
	justify-content: space-between;
	background-color: var(--color-white);
	border-radius: var(--radius-md);
	padding: var(--spacing-base);
	box-shadow: var(--shadow-sm);
	transition: var(--transition-base);
	border: 2px solid transparent;
}

.member-card:active {
	transform: scale(0.98);
}

.member-card.member-active {
	border-color: var(--color-primary);
	background-color: var(--color-bg-hover);
}

.member-main {
	display: flex;
	align-items: center;
	flex: 1;
	min-width: 0;
}

.member-avatar {
	width: 48px;
	height: 48px;
	border-radius: var(--radius-full);
	background: linear-gradient(135deg, var(--color-primary), var(--color-primary-light));
	display: flex;
	align-items: center;
	justify-content: center;
	margin-right: var(--spacing-md);
	flex-shrink: 0;
	box-shadow: 0 2px 8px rgba(var(--color-primary-rgb), 0.2);
}

.avatar-text {
	font-size: var(--font-size-xl);
	font-weight: var(--font-weight-bold);
	color: var(--color-white);
}

.member-info {
	flex: 1;
	min-width: 0;
}

.member-name-row {
	display: flex;
	align-items: center;
	gap: var(--spacing-sm);
	margin-bottom: 4px;
}

.member-name {
	font-size: var(--font-size-md);
	font-weight: var(--font-weight-semibold);
	color: var(--color-text-primary);
}

.role-badge {
	padding: 2px 8px;
	border-radius: var(--radius-full);
	font-size: var(--font-size-xs);
	font-weight: var(--font-weight-medium);
}

.role-badge-admin {
	background-color: #fef3e6;
	color: #c87619;
}

.role-badge-member {
	background-color: var(--color-bg-active);
	color: var(--color-primary-dark);
}

.role-text {
	font-size: var(--font-size-xs);
}

.member-id {
	font-size: var(--font-size-xs);
	color: var(--color-text-secondary);
}

.member-action {
	flex-shrink: 0;
	margin-left: var(--spacing-md);
}

.member-switch {
	transform: scale(0.9);
}


/* ===== 空状态 ===== */
.empty-state {
	grid-column: 1 / -1;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	padding: var(--spacing-xxxl) var(--spacing-base);
}

.empty-icon {
	font-size: 64px;
	margin-bottom: var(--spacing-base);
	opacity: 0.5;
}

.empty-text {
	font-size: var(--font-size-base);
	color: var(--color-text-secondary);
}

/* ===== 响应式优化 ===== */
@media (max-width: 375px) {
	.stat-value {
		font-size: var(--font-size-xxl);
	}

	.member-avatar {
		width: 40px;
		height: 40px;
	}

	.avatar-text {
		font-size: var(--font-size-base);
	}
}

</style>

<!-- 非 scoped 样式，用于覆盖 switch 组件颜色 -->
<style>
/* H5 平台 switch 选中颜色 */
.member-switch .uni-switch-input.uni-switch-input-checked {
	background-color: var(--color-primary) !important;
	border-color: var(--color-primary) !important;
}
</style>
