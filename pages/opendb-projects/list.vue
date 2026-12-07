<!--
 * 项目列表页面
 *
 * 功能说明：
 * - 展示当前用户参与的所有项目（作为管理员或成员）
 * - 支持新建项目
 * - 小团队场景下默认由管理员直接添加成员，邀请码入口暂不开放
 * - 自动过滤已归档的项目
 * - 点击项目进入任务列表页面
 * - 底部提供已归档项目入口
 *
 * 路由：/pages/opendb-projects/list
-->
<template>
	<view class="workspace-list-page projects-page" :style="skinStyle">
		<view class="workspace-list-header">
			<view class="workspace-heading">
				<text class="workspace-title">我的项目</text>
				<text class="workspace-subtitle">我参与和管理的项目</text>
			</view>
			<button @click="addProject" class="workspace-action uni-button">新建项目</button>
		</view>
		<unicloud-db ref="udb" v-slot:default="{data, loading, error}: ProjectListSlot" collection="opendb-projects"
			where="(managers==$cloudEnv_uid || members==$cloudEnv_uid) && archived != true"
			field="_id,name,cover,description">
			<view v-if="error" class="error-message">{{error.message}}</view>
			<view v-else-if="loading" class="loading-state">
				<uni-load-more :color="skin.primary" status="loading"></uni-load-more>
			</view>
			<view v-else-if="data && data.length > 0">
				<uni-list class="project-items" :border="false">
					<uni-list-item v-for="item in data" :key="item._id" :title="item.name" showArrow :border="false"
						:clickable="true" @click="handleItemClick(item._id, item.name)" />
				</uni-list>
			</view>
			<view v-else class="empty-state">
				<uni-icons type="folder" size="48" color="#e9ecef"></uni-icons>
				<text class="empty-text">暂无项目</text>
				<text class="empty-hint">点击上方按钮创建您的第一个项目</text>
			</view>
		</unicloud-db>

		<!-- 已归档项目入口 -->
		<view class="workspace-list-link archived-link" @click="gotoArchivedProjects">
			<uni-icons type="folder" size="16" color="#6c757d"></uni-icons>
			<text>查看已归档项目</text>
		</view>
	</view>
</template>

<script lang="ts">
	import { defineComponent } from 'vue'
	import { tabBarSkin } from '@/common/tabbar-theme'
	import type { ProjectListSlot } from '@/common/project-api'
	import type { DatabaseListHandle } from '@/common/task-types'

	export default defineComponent({
		mixins: [tabBarSkin],
		onPullDownRefresh() {
			this.reloadProjects(() => uni.stopPullDownRefresh())
		},
		onLoad() {
			uni.$on('refresh-projects', this.reloadProjects)
		},
		onUnload() {
			uni.$off('refresh-projects', this.reloadProjects)
		},
		methods: {
			reloadProjects(callback?: () => void) {
				const udb = this.$refs.udb as DatabaseListHandle | undefined
				udb?.loadData({ clear: true }, callback)
			},
			handleItemClick(id: string, name: string) {
				uni.navigateTo({
					url: '/pages/opendb-task/list?id=' + id + "&name=" + name
				})
			},
			addProject() {
				// 打开新增页面
				uni.navigateTo({
					url: './add',
					events: {
						// 监听新增数据成功后, 刷新当前页面数据
						refreshData: this.reloadProjects
					}
				})
			},
			joinProject() {
				// 预留：小团队场景下默认由管理员直接添加成员，暂不开放邀请码加入入口。
				uni.showToast({
					title: '暂未开放邀请码加入',
					icon: 'none'
				})
			},
			gotoArchivedProjects() {
				// 打开已归档项目页面
				uni.navigateTo({
					url: './list-archived'
				})
			}
		}
	})
</script>

<style scoped>
	@media (max-width: 799px) {
		.projects-page {
			padding-bottom: calc(var(--list-gutter) + var(--tabbar-height, 50px) + var(--safe-area-bottom, 0px));
		}
		/* #ifndef MP */
		.projects-page { padding-top: 0; }
		.workspace-list-header {
			margin-left: calc(0px - var(--list-gutter));
			margin-right: calc(0px - var(--list-gutter));
			padding-top: calc(20px + max(var(--status-bar-height, 0px), var(--safe-area-top, 0px)));
			border-radius: 0;
		}
		/* #endif */
		/* #ifdef MP-WEIXIN */
		.workspace-heading { display: none; }
		.workspace-list-header { justify-content: flex-end; }
		/* #endif */
	}

	/* 错误提示 */
	.error-message {
		padding: 40px;
		text-align: center;
		background-color: #fef0f0;
		border: 1px solid #fde2e2;
		border-radius: 8px;
		color: #e74c3c;
		font-size: 14px;
	}

	/* 加载状态 */
	.loading-state {
		padding: 40px;
		text-align: center;
	}

	/* 空状态 */
	.empty-state {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		padding: 64px 24px;
		background-color: #ffffff;
		border-radius: 12px;
		border: 2px dashed #e9ecef;
	}

	.empty-text {
		margin-top: 16px;
		color: #6c757d;
		font-size: 16px;
		font-weight: 500;
	}

	.empty-hint {
		margin-top: 8px;
		color: #adb5bd;
		font-size: 13px;
	}

	/* 已归档项目入口 */
	.archived-link {
		margin-top: var(--list-gap);
	}
</style>

<!-- 无 scoped 样式块，用于覆盖子组件样式（兼容小程序） -->
<style lang="scss">
/* projects/list.vue - uni-list 样式 */
.projects-page .project-items {
	background-color: transparent;
	gap: var(--spacing-md);
}

.project-items .uni-list-item {
	background-color: var(--color-bg-card);
	border-radius: var(--radius-lg);
	border: 1px solid var(--color-border);
	transition: border-color 0.2s, box-shadow 0.2s;
	box-shadow: var(--shadow-sm);
}

.project-items .uni-list-item:hover {
	border-color: var(--color-primary);
	box-shadow: var(--shadow-primary);
}

.project-items .uni-list-item__content-title {
	color: var(--color-text-primary);
	font-weight: var(--font-weight-medium);
	font-size: var(--font-size-md);
}

.project-items .uni-list-item:hover .uni-list-item__content-title {
	color: var(--color-primary);
}

.project-items .uni-list-item .uni-icons {
	color: #adb5bd;
	transition: all 0.25s ease;
}

.project-items .uni-list-item:hover .uni-icons {
	color: var(--color-primary) !important;
}
</style>
