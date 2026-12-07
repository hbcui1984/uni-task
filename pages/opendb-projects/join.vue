<!--
 * 加入项目页面
 *
 * 功能说明：
 * - 通过邀请码加入项目
 * - 支持直接输入邀请码或通过邀请链接访问
 * - 验证邀请码有效性（48小时有效期）
 * - 已是项目成员时显示提示信息
 *
 * 路由：/pages/opendb-projects/join?code={inviteCode}
-->
<template>
	<view class="join-container" :style="skinStyle">
		<CustomNavBar title="加入项目" />

		<view class="join-content">
			<!-- 项目信息展示 -->
			<view v-if="projectInfo" class="project-card">
				<view class="project-icon">📁</view>
				<text class="project-name">{{ projectInfo.name }}</text>
				<text v-if="projectInfo.description" class="project-desc">{{ projectInfo.description }}</text>

				<view class="join-status">
					<view v-if="alreadyMember" class="status-message success">
						<text class="status-icon">✓</text>
						<text class="status-text">您已是该项目成员</text>
					</view>
					<button v-else class="join-btn" @click="joinProject" :disabled="joining">
						{{ joining ? '加入中...' : '加入项目' }}
					</button>
				</view>
			</view>

			<!-- 输入邀请码 -->
			<view v-else class="input-card">
				<text class="input-title">请输入邀请码</text>
				<input
					class="code-input"
					v-model="inviteCode"
					:placeholder="showInvitePlaceholder ? '输入6位邀请码' : ''"
					placeholder-class="code-input-placeholder"
					maxlength="6"
					:focus="true"
					@input="handleInviteCodeInput"
					@focus="handleInviteCodeFocus"
					@blur="handleInviteCodeBlur"
					@confirm="checkInviteCode"
				/>
				<button class="check-btn" @click="checkInviteCode" :disabled="checking || inviteCode.length !== 6">
					{{ checking ? '验证中...' : '验证邀请码' }}
				</button>

				<view class="tips">
					<text class="tips-title">💡 提示</text>
					<text class="tips-text">• 请向项目管理员获取邀请码</text>
					<text class="tips-text">• 邀请码有效期为48小时</text>
					<text class="tips-text">• 输入邀请码即可加入项目</text>
				</view>
			</view>
		</view>
	</view>
</template>

<script lang="ts">
	import { defineComponent } from 'vue'
	import CustomNavBar from '@/components/CustomNavBar/CustomNavBar.vue'
	import type { InviteProject, ProjectApi } from '@/common/project-api'
	import type { ValueEvent } from '@/common/task-types'

	function normalizeInviteCode(value: string) {
		return value.replace(/\s+/g, '').toUpperCase()
	}

	export default defineComponent({
		components: {
			CustomNavBar
		},
		data() {
			return {
				inviteCode: '',
				showInvitePlaceholder: true,
				projectInfo: null as InviteProject | null,
				alreadyMember: false,
				checking: false,
				joining: false
			}
		},
		onLoad(options) {
			// 从URL参数获取邀请码
			if (typeof options.code === 'string' && options.code) {
				this.inviteCode = normalizeInviteCode(options.code)
				this.checkInviteCode()
			}
		},
		methods: {
			handleInviteCodeInput(e: Event | ValueEvent<string>) {
				if (!('detail' in e)) return
				const value = normalizeInviteCode(e.detail.value || '')
				this.inviteCode = value
				this.showInvitePlaceholder = !value
			},

			handleInviteCodeFocus() {
				this.showInvitePlaceholder = false
			},

			handleInviteCodeBlur() {
				this.showInvitePlaceholder = !this.inviteCode
			},

			// 验证邀请码
			async checkInviteCode() {
				if (this.checking) return
				const code = this.inviteCode
				if (!/^[A-Z0-9]{6}$/.test(code)) {
					return uni.showToast({
						title: '请输入6位邀请码',
						icon: 'none'
					})
				}

				this.checking = true

				try {
					const projectCo: ProjectApi = uniCloud.importObject('project-co', { customUI: true })
					const result = await projectCo.getInviteProject(code)
					// 请求期间输入可能已更改，只显示当前邀请码对应的预览。
					if (this.inviteCode !== code) return
					if (result.errCode !== 0) throw result
					this.projectInfo = result.data
					this.alreadyMember = Boolean(result.data.role)
					if (this.alreadyMember) {
						uni.showToast({
							title: result.data.role === 'manager' ? '您是该项目管理员' : '您已是该项目成员',
							icon: 'none'
						})
					}
				} catch (err) {
					if (this.inviteCode === code) {
						uni.showToast({ title: err.errMsg || '验证失败，请重试', icon: 'none' })
					}
				} finally {
					this.checking = false
				}
			},

			// 加入项目
			async joinProject() {
				if (!this.projectInfo || this.joining || this.alreadyMember) return

				this.joining = true

				try {
					const projectCo: ProjectApi = uniCloud.importObject('project-co', { customUI: true })
					// 提交预览时的项目 ID，服务端据此复核当前邀请码指向的项目。
					const result = await projectCo.joinByInviteCode(this.inviteCode, this.projectInfo._id)
					if (result.errCode !== 0) throw result
					const { _id, name } = result.data
					uni.$emit('refresh-projects')

					uni.showToast({
						title: '加入项目成功',
						icon: 'success'
					})

					// 延迟跳转到项目任务列表
					setTimeout(() => {
						uni.redirectTo({
							url: `/pages/opendb-task/list?id=${encodeURIComponent(_id)}&name=${encodeURIComponent(name)}`,
							complete: () => { this.joining = false }
						})
					}, 1500)
				} catch (err) {
					if (err.errCode === 'INVITE_INVALID') this.projectInfo = null
					uni.showToast({
						title: err.errMsg || '加入失败，请重试',
						icon: 'none'
					})
					this.joining = false
				}
			}
		}
	})
</script>

<style scoped>
.join-container {
	min-height: 100vh;
	background-color: var(--color-bg-page);
}

.join-content {
	padding: var(--spacing-xl) var(--spacing-base);
	max-width: 600px;
	margin: 0 auto;
}

/* ===== 项目卡片 ===== */
.project-card {
	background-color: var(--color-white);
	border-radius: var(--radius-lg);
	padding: var(--spacing-xxxl) var(--spacing-xl);
	box-shadow: var(--shadow-md);
	display: flex;
	flex-direction: column;
	align-items: center;
	text-align: center;
}

.project-icon {
	font-size: 64px;
	margin-bottom: var(--spacing-lg);
}

.project-name {
	font-size: var(--font-size-xxxl);
	font-weight: var(--font-weight-bold);
	color: var(--color-text-primary);
	margin-bottom: var(--spacing-sm);
}

.project-desc {
	font-size: var(--font-size-base);
	color: var(--color-text-secondary);
	line-height: 1.6;
	margin-bottom: var(--spacing-xl);
}

.join-status {
	width: 100%;
	margin-top: var(--spacing-lg);
}

.status-message {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: var(--spacing-sm);
	padding: var(--spacing-md);
	border-radius: var(--radius-base);
}

.status-message.success {
	background-color: #e6fcf5;
	color: #359568;
}

.status-icon {
	font-size: var(--font-size-xl);
}

.status-text {
	font-size: var(--font-size-base);
	font-weight: var(--font-weight-medium);
}

.join-status button.join-btn {
	width: 100%;
	padding: var(--spacing-md);
	background-color: var(--color-primary);
	color: var(--color-white);
	border: none;
	border-radius: var(--radius-base);
	font-size: var(--font-size-lg);
	font-weight: var(--font-weight-semibold);
	cursor: pointer;
	transition: var(--transition-base);
	box-shadow: var(--shadow-primary);
}

.join-status button.join-btn:hover,
.join-status button.join-btn.button-hover {
	background-color: var(--color-primary-dark);
	box-shadow: var(--shadow-primary-lg);
}

.join-status button.join-btn:active {
	transform: translateY(1px);
}

.join-status button.join-btn[disabled] {
	opacity: 0.6;
	cursor: not-allowed;
}

/* ===== 输入卡片 ===== */
.input-card {
	background-color: var(--color-white);
	border-radius: var(--radius-lg);
	padding: var(--spacing-xl);
	box-shadow: var(--shadow-md);
	box-sizing: border-box;
	width: 100%;
}

.input-title {
	display: block;
	font-size: var(--font-size-xl);
	font-weight: var(--font-weight-semibold);
	color: var(--color-text-primary);
	margin-bottom: var(--spacing-lg);
	text-align: center;
}

.code-input {
	width: auto;
	height: 56px;
	padding: 0 var(--spacing-md);
	font-size: var(--font-size-xxl);
	line-height: 56px;
	font-weight: var(--font-weight-bold);
	color: var(--color-primary);
	text-align: center;
	letter-spacing: 2px;
	border: 2px solid var(--color-border);
	border-radius: var(--radius-base);
	background-color: var(--color-bg-active);
	text-transform: uppercase;
	font-family: 'Courier New', monospace;
	transition: var(--transition-base);
	display: block;
	margin: 0 2px;
}

.code-input-placeholder {
	font-size: var(--font-size-lg);
	line-height: 56px;
	font-weight: var(--font-weight-medium);
	letter-spacing: 0;
	color: var(--color-text-secondary);
}

.code-input:focus {
	border-color: var(--color-primary);
	box-shadow: 0 0 0 3px rgba(var(--color-primary-rgb), 0.1);
	outline: none;
}

.input-card button.check-btn {
	width: 100%;
	margin-top: var(--spacing-lg);
	padding: var(--spacing-md);
	background-color: var(--color-primary);
	color: var(--color-white);
	border: none;
	border-radius: var(--radius-base);
	font-size: var(--font-size-lg);
	font-weight: var(--font-weight-semibold);
	cursor: pointer;
	transition: var(--transition-base);
}

.input-card button.check-btn:hover,
.input-card button.check-btn.button-hover {
	background-color: var(--color-primary-dark);
}

.input-card button.check-btn:active {
	transform: translateY(1px);
}

.input-card button.check-btn[disabled] {
	opacity: 0.6;
	cursor: not-allowed;
}

/* ===== 提示信息 ===== */
.tips {
	margin-top: var(--spacing-xl);
	padding: var(--spacing-base);
	background-color: var(--color-gray-1);
	border-radius: var(--radius-base);
}

.tips-title {
	display: block;
	font-size: var(--font-size-base);
	font-weight: var(--font-weight-semibold);
	color: var(--color-text-primary);
	margin-bottom: var(--spacing-sm);
}

.tips-text {
	display: block;
	font-size: var(--font-size-sm);
	color: var(--color-text-secondary);
	line-height: 2;
}

/* #ifdef MP-WEIXIN */
.code-input {
	height: 48px;
	padding: 0 16px;
	font-size: 18px;
	line-height: 48px;
	letter-spacing: 1px;
	font-family: inherit;
	font-weight: 600;
}

.code-input-placeholder {
	font-size: 16px;
	line-height: 48px;
}
/* #endif */
</style>
