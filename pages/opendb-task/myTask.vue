<!--
 * 我的任务页面
 *
 * 功能说明：
 * - 展示当前用户被分配的所有未完成任务
 * - 任务按所属项目分组显示
 * - 支持折叠/展开项目分组
 * - 显示任务截止日期、优先级、逾期状态
 * - 点击任务跳转到任务详情
 *
 * 路由：/pages/opendb-task/myTask
-->
<template>
	<view class="my-task-page" :class="{ 'my-task-page--immersive': useImmersiveHeader }" :style="skinStyle">
		<!-- 页面标题 -->
		<view class="page-header" :class="{ 'page-header--immersive': useImmersiveHeader }" :style="pageHeaderStyle">
			<!-- #ifndef MP-WEIXIN -->
			<text class="page-title">我的任务</text>
			<!-- #endif -->
			<text class="task-summary" v-if="totalCount > 0">共 {{ totalCount }} 项待办</text>
		</view>

		<!-- 加载中 -->
		<view v-if="loading" class="loading-container">
			<text class="loading-text">加载中...</text>
		</view>

		<!-- 无任务 -->
		<view v-else-if="!projectList || projectList.length === 0" class="empty-container">
			<uni-icons type="checkbox" size="48" color="#ccc"></uni-icons>
			<text class="empty-text">暂无分配给你的任务</text>
			<text class="empty-hint">当有人将任务分配给你时，会显示在这里</text>
		</view>

		<!-- 任务列表按项目分组 -->
		<view v-else class="project-list">
			<view v-for="project in projectList" :key="project._id" class="project-section">
				<!-- 项目标题 -->
				<view class="project-header" @click="toggleProject(project._id)">
					<view class="project-info">
						<uni-icons :type="expandedProjects[project._id] ? 'bottom' : 'right'" size="16" :color="skin.primary"></uni-icons>
						<text class="project-name">{{ project.name }}</text>
						<text class="project-count">({{ project.taskCount }})</text>
					</view>
					<view class="project-action" @click.stop="goToProject(project._id, project.name)">
						<uni-icons type="right" size="14" color="#7b8a97"></uni-icons>
					</view>
				</view>

				<!-- 项目下的任务分组 -->
				<view v-show="expandedProjects[project._id]" class="task-groups">
					<!-- 未分组的任务 -->
					<view v-if="project.ungroupedTasks && project.ungroupedTasks.length > 0" class="task-group">
						<view class="task-list-custom">
							<template v-for="task in project.ungroupedTasks" :key="task._id">
								<!-- 情况1: 子任务，父任务负责人不是自己 - 显示灰色父任务行 -->
								<view v-if="task.parentTask" class="parent-task-row" @click="goToTaskDetail(task.parentTask._id, project._id)">
									<checkbox disabled class="checkbox-disabled" />
									<view class="task-content">
										<text class="parent-task-title">{{ task.parentTask.title }}</text>
									</view>
									<view class="task-meta">
										<view class="parent-task-assignee">{{ task.parentTask.assigneeName || '无负责人' }}</view>
									</view>
								</view>
								<!-- 情况1的子任务行（缩进） -->
								<view v-if="task.parentTask" class="task-row task-row--child" @click="goToTaskDetail(task._id, project._id)">
									<TaskItem :task="task" :members="memberList" :showAssignee="false" @finish="finishTask" @save-deadline="saveDeadline" />
								</view>
								<!-- 情况2: 父任务（自己负责），正常显示 -->
								<template v-if="!task.parentTask">
									<view class="task-row" @click="goToTaskDetail(task._id, project._id)">
										<TaskItem :task="task" :members="memberList" :showAssignee="false" @finish="finishTask" @save-deadline="saveDeadline" />
									</view>
									<!-- 父任务下的子任务（缩进显示） -->
									<view v-for="child in task.children" :key="child._id" class="task-row task-row--child" @click="goToTaskDetail(child._id, project._id)">
										<TaskItem :task="child" :members="memberList" :showAssignee="false" @finish="finishTask" @save-deadline="saveDeadline" />
									</view>
								</template>
							</template>
						</view>
					</view>

					<!-- 分组的任务 -->
					<view v-for="group in project.groups" :key="group._id" class="task-group">
						<view class="group-header">
							<uni-icons type="folder" size="14" :color="skin.primary"></uni-icons>
							<text class="group-name">{{ group.name }}</text>
							<text class="group-count">({{ group.tasks.length }})</text>
						</view>
						<view class="task-list-custom">
							<template v-for="task in group.tasks" :key="task._id">
								<!-- 情况1: 子任务，父任务负责人不是自己 - 显示灰色父任务行 -->
								<view v-if="task.parentTask" class="parent-task-row" @click="goToTaskDetail(task.parentTask._id, project._id)">
									<checkbox disabled class="checkbox-disabled" />
									<view class="task-content">
										<text class="parent-task-title">{{ task.parentTask.title }}</text>
									</view>
									<view class="task-meta">
										<view class="parent-task-assignee">{{ task.parentTask.assigneeName || '无负责人' }}</view>
									</view>
								</view>
								<!-- 情况1的子任务行（缩进） -->
								<view v-if="task.parentTask" class="task-row task-row--child" @click="goToTaskDetail(task._id, project._id)">
									<TaskItem :task="task" :members="memberList" :showAssignee="false" @finish="finishTask" @save-deadline="saveDeadline" />
								</view>
								<!-- 情况2: 父任务（自己负责），正常显示 -->
								<template v-if="!task.parentTask">
									<view class="task-row" @click="goToTaskDetail(task._id, project._id)">
										<TaskItem :task="task" :members="memberList" :showAssignee="false" @finish="finishTask" @save-deadline="saveDeadline" />
									</view>
									<!-- 父任务下的子任务（缩进显示） -->
									<view v-for="child in task.children" :key="child._id" class="task-row task-row--child" @click="goToTaskDetail(child._id, project._id)">
										<TaskItem :task="child" :members="memberList" :showAssignee="false" @finish="finishTask" @save-deadline="saveDeadline" />
									</view>
								</template>
							</template>
						</view>
					</view>
				</view>
			</view>
		</view>

	</view>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import type { MemberOption, ProjectRow, TaskGroup, TaskRow } from '@/common/task-types'
import { getCurrentUserId } from '@/utils/auth'
import TaskItem from '@/components/TaskItem/TaskItem.vue'
import {
	createTopInsetStyle,
	getLayoutMetrics
} from '@/utils/layout'

import { tabBarSkin } from '@/common/tabbar-theme'

type MyTaskParent = Pick<TaskRow, '_id' | 'title' | 'assignee'> & {
	group_id?: string | null
	assigneeName?: string
}
type MyTask = Pick<TaskRow, '_id' | 'title' | 'deadline' | 'priority' | 'status' | 'parent_id'> & {
	project_id: string
	group_id?: string | null
	assignee: string
	children?: MyTask[]
	parentTask?: MyTaskParent
}
type ProjectSummary = Pick<ProjectRow, '_id' | 'name'>
type GroupSummary = Pick<TaskGroup, '_id' | 'name' | 'order'>
type TaskGroupSection = Required<GroupSummary> & { tasks: MyTask[] }
type ProjectTaskSection = ProjectSummary & { taskCount: number; ungroupedTasks: MyTask[] }

export default defineComponent({
	mixins: [tabBarSkin],
	components: {
		TaskItem
	},
	data() {
		return {
			loading: true,
			userId: '',
			projectList: [] as (ProjectTaskSection & { groups: TaskGroupSection[] })[],
			expandedProjects: {} as Partial<Record<string, boolean>>,
			totalCount: 0,
			memberList: [] as MemberOption[],
			safeAreaTop: 0,
			isMobileLayout: false,
			useImmersiveHeader: false
		}
	},
	computed: {
		pageHeaderStyle() {
			return createTopInsetStyle({
				safeAreaTop: this.safeAreaTop,
				isMobile: this.isMobileLayout
			}, {
				mobileBase: 16,
				desktopBase: 0
			})
		}
	},
	onLoad() {
		const metrics = getLayoutMetrics()
		this.safeAreaTop = metrics.safeAreaTop
		this.isMobileLayout = metrics.isMobile
		this.useImmersiveHeader = metrics.isMobile

		// #ifdef MP
		this.safeAreaTop = 0
		this.useImmersiveHeader = false
		// #endif

		this.userId = getCurrentUserId()
		this.loadMyTasks()
	},
	onShow() {
		// 每次显示页面时刷新数据
		if (this.userId) {
			this.loadMyTasks()
		}
	},
	onPullDownRefresh() {
		this.loadMyTasks().finally(() => {
			uni.stopPullDownRefresh()
		})
	},
	methods: {
		async loadMyTasks(): Promise<void> {
			if (!this.userId) {
				this.loading = false
				return
			}

			this.loading = true

			try {
				const db = uniCloud.database()
				const dbCmd = db.command

				// 查询分配给当前用户的所有未完成任务
				const { result: taskResult }: { result: { data: MyTask[] } } = await db.collection('opendb-task')
					.where({
						assignee: this.userId,
						status: dbCmd.neq(2) // 未完成的任务
					})
					.field('_id,title,deadline,priority,status,project_id,group_id,parent_id,assignee')
					.orderBy('deadline', 'asc')
					.limit(500)
					.get()

				const tasks = taskResult.data || []

				if (tasks.length === 0) {
					this.projectList = []
					this.totalCount = 0
					this.loading = false
					return
				}

				// 获取所有涉及的项目ID
				const projectIds = [...new Set(tasks.map(t => t.project_id).filter(Boolean))]

				// 获取所有涉及的分组ID
				const groupIds = [...new Set(tasks.map(t => t.group_id).filter((id): id is string => Boolean(id)))]

				// 获取所有父任务ID
				const parentIds = [...new Set(tasks.map(t => t.parent_id).filter((id): id is string => Boolean(id)))]

				// 查询项目信息
				const projectMap: Record<string, ProjectSummary> = {}
				if (projectIds.length > 0) {
					const { result: projectResult }: { result: { data: ProjectSummary[] } } = await db.collection('opendb-projects')
						.where({
							_id: dbCmd.in(projectIds)
						})
						.field('_id,name')
						.get()

					projectResult.data.forEach(p => {
						projectMap[p._id] = p
					})
				}

				// 查询父任务信息（使用 JQL 联表查询获取负责人信息）
				const parentTaskMap: Partial<Record<string, MyTaskParent>> = {}
				if (parentIds.length > 0) {
					const taskTemp = db.collection('opendb-task')
						.where({ _id: dbCmd.in(parentIds) })
						.field('_id,title,assignee,group_id')
						.getTemp()
					const userTemp = db.collection('uni-id-users')
						.field('_id,nickname')
						.getTemp()

					const { result: parentResult }: { result: { data: MyTaskParent[] } } = await db.collection(taskTemp, userTemp)
						.get()

					parentResult.data.forEach(p => {
						// JQL联表后 assignee 是数组格式 [{_id, nickname}]
						if (Array.isArray(p.assignee) && p.assignee.length > 0) {
							p.assigneeName = p.assignee[0].nickname
						}
						parentTaskMap[p._id] = p
					})
				}

				// 过滤掉已删除项目的任务（项目不存在于 projectMap 中的任务）
				const validTasks = tasks.filter(task => {
					return task.project_id && projectMap[task.project_id]
				})
				this.totalCount = validTasks.length

				if (validTasks.length === 0) {
					this.projectList = []
					this.loading = false
					return
				}

				// 查询分组信息
				const groupMap: Record<string, GroupSummary> = {}
				// 合并任务的分组ID和父任务的分组ID
				const allGroupIds = [...new Set([
					...groupIds,
					...Object.values(parentTaskMap).map(p => p?.group_id).filter((id): id is string => Boolean(id))
				])]
				if (allGroupIds.length > 0) {
					const { result: groupResult }: { result: { data: GroupSummary[] } } = await db.collection('task-group')
						.where({
							_id: dbCmd.in(allGroupIds)
						})
						.field('_id,name,order')
						.get()

					groupResult.data.forEach(g => {
						groupMap[g._id] = g
					})
				}

				// 按项目组织任务（使用过滤后的有效任务）
				const projectTaskMap: Record<string, ProjectTaskSection & { groupedTasks: Record<string, TaskGroupSection> }> = {}

				// 先区分父任务和子任务
				const parentTasks = validTasks.filter(t => !t.parent_id)
				const childTasks = validTasks.filter((task): task is MyTask & { parent_id: string } => Boolean(task.parent_id))

				// 创建父任务ID到子任务的映射
				const parentToChildrenMap: Record<string, MyTask[]> = {}
				childTasks.forEach(child => {
					if (!parentToChildrenMap[child.parent_id]) {
						parentToChildrenMap[child.parent_id] = []
					}
					parentToChildrenMap[child.parent_id].push(child)
				})

				// 处理父任务（包含自己分配的子任务）
				parentTasks.forEach(task => {
					const projectId = task.project_id
					if (!projectTaskMap[projectId]) {
						projectTaskMap[projectId] = {
							_id: projectId,
							name: projectMap[projectId].name,
							taskCount: 0,
							ungroupedTasks: [],
							groupedTasks: {}
						}
					}

					projectTaskMap[projectId].taskCount++

					// 挂载子任务
					task.children = parentToChildrenMap[task._id] || []
					// 子任务也计入总数，但不重复添加到列表
					task.children.forEach(() => {
						projectTaskMap[projectId].taskCount++
					})

					// 确定分组
					const effectiveGroupId = task.group_id

					if (effectiveGroupId && groupMap[effectiveGroupId]) {
						const groupId = effectiveGroupId
						if (!projectTaskMap[projectId].groupedTasks[groupId]) {
							projectTaskMap[projectId].groupedTasks[groupId] = {
								_id: groupId,
								name: groupMap[groupId].name,
								order: groupMap[groupId].order || 0,
								tasks: []
							}
						}
						projectTaskMap[projectId].groupedTasks[groupId].tasks.push(task)
					} else {
						projectTaskMap[projectId].ungroupedTasks.push(task)
					}
				})

				// 处理父任务不在列表中的子任务（父任务负责人不是自己）
				childTasks.forEach(task => {
					// 如果父任务已在列表中（负责人是自己），则跳过（已经作为子任务挂载）
					if (parentTasks.find(p => p._id === task.parent_id)) {
						return
					}

					const projectId = task.project_id
					if (!projectTaskMap[projectId]) {
						projectTaskMap[projectId] = {
							_id: projectId,
							name: projectMap[projectId].name,
							taskCount: 0,
							ungroupedTasks: [],
							groupedTasks: {}
						}
					}

					projectTaskMap[projectId].taskCount++

					// 添加父任务信息
					const parentTask = parentTaskMap[task.parent_id]
					if (parentTask) {
						task.parentTask = parentTask
					}

					// 确定分组：子任务跟随父任务的分组
					const effectiveGroupId = task.parentTask
						? task.parentTask.group_id
						: task.group_id

					if (effectiveGroupId && groupMap[effectiveGroupId]) {
						const groupId = effectiveGroupId
						if (!projectTaskMap[projectId].groupedTasks[groupId]) {
							projectTaskMap[projectId].groupedTasks[groupId] = {
								_id: groupId,
								name: groupMap[groupId].name,
								order: groupMap[groupId].order || 0,
								tasks: []
							}
						}
						projectTaskMap[projectId].groupedTasks[groupId].tasks.push(task)
					} else {
						projectTaskMap[projectId].ungroupedTasks.push(task)
					}
				})

				// 转换为数组并排序
				this.projectList = Object.values(projectTaskMap).map(project => ({
					...project,
					groups: Object.values(project.groupedTasks).sort((a, b) => (a.order || 0) - (b.order || 0))
				})).sort((a, b) => b.taskCount - a.taskCount) // 按任务数量降序

				// 默认展开所有项目
				this.projectList.forEach(p => {
					if (this.expandedProjects[p._id] === undefined) {
						this.expandedProjects[p._id] = true
					}
				})

			} catch (e) {
				console.error('加载我的任务失败:', e)
				uni.showToast({
					title: '加载失败',
					icon: 'none'
				})
			} finally {
				this.loading = false
			}
		},

		toggleProject(projectId: string): void {
			this.expandedProjects[projectId] = !this.expandedProjects[projectId]
		},

		goToProject(projectId: string, projectName: string): void {
			uni.navigateTo({
				url: `/pages/opendb-task/list?id=${projectId}&name=${encodeURIComponent(projectName)}`
			})
		},

		goToTaskDetail(taskId: string, projectId: string): void {
			uni.navigateTo({
				url: `/pages/opendb-task/detail?id=${taskId}&pid=${projectId}`,
				events: {
					refreshTaskList: () => {
						this.loadMyTasks()
					}
				}
			})
		},

		async finishTask(taskId: string): Promise<void> {
			try {
				await uniCloud.database().collection('opendb-task').doc(taskId).update({
					status: 2
				})
				uni.showToast({
					title: '已完成',
					icon: 'success'
				})
				this.loadMyTasks()
			} catch (e) {
				console.error('完成任务失败:', e)
				uni.showToast({
					title: '操作失败',
					icon: 'none'
				})
			}
		},

		async saveDeadline(taskId: string, value: string): Promise<void> {
			try {
				const db = uniCloud.database()
				const deadline = value ? new Date(value).getTime() : null

				await db.collection('opendb-task').doc(taskId).update({
					deadline: deadline
				})

				// 局部更新本地数据
				this.updateLocalTask(taskId, { deadline })

				uni.showToast({
					title: deadline ? '截止日期已更新' : '截止日期已清除',
					icon: 'success'
				})
			} catch (error) {
				console.error('更新截止日期失败:', error)
				uni.showToast({
					title: '更新失败',
					icon: 'none'
				})
			}
		},

		/**
		 * 局部更新本地任务数据
		 * @param {string} taskId - 任务ID
		 * @param {object} updates - 要更新的字段
		 */
		updateLocalTask(taskId: string, updates: { deadline: number | null }): boolean {
			for (const project of this.projectList) {
				const taskLists = [project.ungroupedTasks, ...(project.groups || []).map(group => group.tasks)]
				for (const tasks of taskLists) {
					for (const task of tasks || []) {
						if (task._id === taskId) {
							Object.assign(task, updates)
							return true
						}
						// 查找子任务
						for (const child of task.children || []) {
							if (child._id === taskId) {
								Object.assign(child, updates)
								return true
							}
						}
					}
				}
			}
			return false
		},

	}
})
</script>

<style lang="scss" scoped>
.my-task-page {
	min-height: 100vh;
	background: linear-gradient(to bottom, var(--color-primary-faint), #f7f8fa);
	padding: 24px;
	padding-bottom: calc(24px + var(--tabbar-height, 50px) + var(--safe-area-bottom, 0px));

	@media screen and (max-width: 767px) {
		padding: 16px;
		padding-bottom: calc(16px + var(--tabbar-height, 50px) + var(--safe-area-bottom, 0px));
	}

	@media screen and (min-width: 768px) {
		padding: 32px 48px;
		padding-bottom: 32px;
		max-width: 1200px;
		margin: 0 auto;
	}
}

.my-task-page--immersive {
	padding-top: 0;
}

.page-header {
	margin-bottom: 24px;
	display: flex;
	align-items: baseline;
	gap: 12px;

	@media screen and (max-width: 767px) {
		flex-direction: column;
		align-items: flex-start;
		gap: 4px;
		margin-bottom: 16px;
	}
}

.page-header--immersive {
	flex-direction: row;
	justify-content: space-between;
	gap: 10px;
	align-items: flex-start;
	align-items: center;
	margin: 0 -16px 12px;
	padding: 8px 16px 10px;
	background: linear-gradient(180deg, var(--color-accent-wash, #edf8f2) 0%, var(--color-accent-mist, #f7fbf9) 100%);
	border-radius: 0;
	box-shadow: 0 8px 18px rgba(var(--color-primary-rgb), 0.08);
	border-bottom: 1px solid rgba(var(--color-primary-rgb), 0.12);
}

.page-title {
	font-size: 24px;
	font-weight: 700;
	color: #2c3e50;

	@media screen and (max-width: 767px) {
		font-size: 22px;
	}

	@media screen and (min-width: 768px) {
		font-size: 28px;
	}
}

.page-header--immersive .page-title {
	color: #1f2d3d;
	font-size: 17px;
	line-height: 1.25;
	flex: 1;
	min-width: 0;
}

.task-summary {
	font-size: 14px;
	color: #6c757d;
}

.page-header--immersive .task-summary {
	color: var(--color-accent-ink, #1f6f4f);
	font-size: 12px;
	line-height: 1.2;
	padding: 3px 8px;
	background: #ffffff;
	border: 1px solid rgba(var(--color-primary-rgb), 0.18);
	border-radius: 999px;
	white-space: nowrap;
	flex-shrink: 0;
	box-shadow: 0 4px 10px rgba(var(--color-primary-rgb), 0.08);
}

.loading-container,
.empty-container {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	padding: 80px 20px;
	text-align: center;
}

.loading-text {
	color: #6c757d;
	font-size: 15px;
}

.empty-text {
	margin-top: 16px;
	font-size: 16px;
	color: #6c757d;
}

.empty-hint {
	margin-top: 8px;
	font-size: 13px;
	color: #adb5bd;
}

.project-list {
	display: flex;
	flex-direction: column;
	gap: 20px;
}

.project-section {
	background-color: #ffffff;
	border-radius: 16px;
	overflow: visible;
	border: 1px solid rgba(var(--color-primary-rgb), 0.08);
	box-shadow: 0 10px 28px rgba(31, 45, 61, 0.05);
}

.project-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 14px 18px 12px;
	background: linear-gradient(180deg, #ffffff 0%, var(--color-accent-mist, #f8fcfa) 100%);
	border-bottom: 1px solid rgba(var(--color-primary-rgb), 0.08);
	border-left: 4px solid var(--color-primary);
	border-radius: 16px 16px 0 0;
	cursor: pointer;
	transition: all 0.25s ease;
}

.project-header:hover {
	background: linear-gradient(180deg, var(--color-accent-mist, #f9fdfb) 0%, var(--color-accent-wash, #f1faf5) 100%);
}

.project-info {
	display: flex;
	align-items: center;
	gap: 10px;
}


.project-name {
	font-size: 16px;
	font-weight: 600;
	color: #243447;
}

.project-count {
	font-size: 13px;
	color: #6f7f8f;
}

.project-action {
	padding: 6px;
	border-radius: 999px;
	transition: all 0.25s ease;
}


.project-action:hover {
	background-color: rgba(var(--color-primary-rgb), 0.1);
}

.task-groups {
	padding: 0;
	overflow: visible;
}

.task-group {
	border-bottom: 1px solid #f1f3f5;
	overflow: visible;
}

.task-group:last-child {
	border-bottom: none;
}

.group-header {
	display: flex;
	align-items: center;
	padding: 10px 18px 8px 32px;
	background-color: var(--color-accent-mist, #f7faf8);
	border-left: 2px solid rgba(var(--color-primary-rgb), 0.5);
	gap: 6px;
}

.group-name {
	font-size: 14px;
	font-weight: 600;
	color: #2c3e50;
}

.group-count {
	font-size: 12px;
	color: #6c757d;
}

.task-list {
	background-color: transparent;
	padding-left: 24px;
}

/* 自定义任务列表 */
.task-list-custom {
	padding: 6px 0 4px 18px;
	overflow: visible;
}

/* 父任务行样式 */
.parent-task-row {
	display: flex;
	align-items: center;
	gap: 8px;
	margin: 8px 12px 0 4px;
	padding: 8px 12px;
	cursor: pointer;
	transition: all 0.2s ease;
	border: 1px solid rgba(148, 163, 184, 0.16);
	border-radius: 12px;
	background: linear-gradient(180deg, #fafbfc 0%, #f4f6f8 100%);
}

.parent-task-row:hover {
	background: linear-gradient(180deg, #f5f7f9 0%, #eef2f5 100%);
}

.task-content {
	flex: 1;
	min-width: 0;
}

.task-meta {
	flex-shrink: 0;
}

/* 灰色禁用的 checkbox */
.checkbox-disabled {
	opacity: 0.32;
	pointer-events: none;
	transform: scale(0.88);
}

.parent-task-title {
	font-size: 13px;
	color: #66727f;
	line-height: 1.45;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.parent-task-meta {
	display: flex;
	align-items: center;
	margin-left: 12px;
}

.parent-task-assignee {
	font-size: 11px;
	color: #8793a0;
	padding: 2px 8px;
	border-radius: 999px;
	background-color: rgba(255, 255, 255, 0.72);
	border: 1px solid rgba(148, 163, 184, 0.12);
	white-space: nowrap;
}

/* 任务行包装器（用于点击导航） */
.task-row {
	cursor: pointer;
	overflow: visible;
	margin: 0 0 0 4px;
	border-radius: 14px;
}

/* 子任务缩进样式 */
.task-row--child {
	position: relative;
	margin-left: 18px;
	padding-left: 10px;
}

.task-row--child::before {
	content: '';
	position: absolute;
	left: -2px;
	top: 10px;
	bottom: 10px;
	width: 2px;
	border-radius: 999px;
	background: linear-gradient(180deg, rgba(var(--color-primary-rgb), 0.34) 0%, rgba(var(--color-primary-rgb), 0.08) 100%);
}
</style>

<!-- 无 scoped 样式块，用于覆盖子组件样式（兼容小程序） -->
<style lang="scss">
/* myTask - 项目操作按钮图标 */
.my-task-page .project-action:hover .uni-icons {
	color: var(--color-accent-emphasis, #2f8f64) !important;
}

/* myTask - 列表项样式优化 */
.my-task-page .uni-list-item {
	transition: all 0.25s ease;
}

.my-task-page .uni-list-item:hover {
	background-color: var(--color-bg-hover);
}

/* myTask - Checkbox 样式优化 */
.my-task-page checkbox .uni-checkbox-input {
	border-color: var(--color-primary);
}

.my-task-page checkbox .uni-checkbox-input.uni-checkbox-input-checked {
	background-color: var(--color-primary);
	border-color: var(--color-primary);
}
</style>
