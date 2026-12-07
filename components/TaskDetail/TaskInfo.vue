<template>
	<view class="task-info">
		<!-- 负责人 -->
		<view class="info-item">
			<uni-icons type="contact" :color="skin.primary" class="info-icon"></uni-icons>
			<uni-data-select
				class="info-select"
				:clear-icon="false"
				v-model="localAssignee"
				:localdata="members"
				@change="handleAssigneeChange">
			</uni-data-select>
		</view>

		<!-- 截止日期 -->
		<view class="info-item">
			<uni-icons type="calendar" :color="skin.primary" class="info-icon"></uni-icons>
			<view :class="{ 'deadline-overdue': isOverdue }">
				<uni-datetime-picker
					type="date"
					v-model="localDeadline"
					@change="handleDeadlineChange">
					{{ localDeadline || '设置截止日期' }}
				</uni-datetime-picker>
			</view>
		</view>

		<!-- 优先级 -->
		<view class="info-item">
			<uni-icons type="tune" :color="skin.primary" class="info-icon"></uni-icons>
			<picker
				:value="task.priority"
				:range="priorityOptions"
				@change="handlePriorityChange">
				<view class="info-picker">{{ task.priority == null ? '' : priorityOptions[task.priority] }}</view>
			</picker>
		</view>
	</view>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import type { Assignee, DateValue, MemberOption, TaskRow, ValueEvent } from '@/common/task-types'
import { isOverdue, PRIORITY_OPTIONS } from '@/utils/task'

type TaskInfoRow = Pick<TaskRow, 'deadline' | 'priority'> & { assignee?: Extract<Assignee, string | null> }

export default defineComponent({
	name: 'TaskInfo',
	props: {
		task: {
			type: Object as PropType<TaskInfoRow>,
			required: true
		},
		members: {
			type: Array as PropType<MemberOption[]>,
			default: () => []
		}
	},
	emits: {
		'assignee-change': (_assigneeId: string) => true,
		'deadline-change': (_date: string) => true,
		'priority-change': (_priority: number) => true
	},
	data() {
		return {
			localAssignee: this.task.assignee || '',
			localDeadline: this.task.deadline || '',
			priorityOptions: PRIORITY_OPTIONS.map(p => p.text)
		}
	},
	computed: {
		isOverdue(): boolean {
			return isOverdue(this.localDeadline)
		}
	},
	watch: {
		'task.assignee'(val: TaskInfoRow['assignee']): void {
			this.localAssignee = val || ''
		},
		'task.deadline'(val: DateValue): void {
			this.localDeadline = val || ''
		}
	},
	methods: {
		handleAssigneeChange(val: string): void {
			this.$emit('assignee-change', val)
		},
		handleDeadlineChange(val: string): void {
			this.$emit('deadline-change', val)
		},
		handlePriorityChange(e: ValueEvent<string | number>): void {
			const priority = parseInt(String(e.detail.value))
			this.$emit('priority-change', priority)
		}
	}
})
</script>

<style scoped>
.task-info {
	display: flex;
	flex-wrap: wrap;
	margin-top: 16px;
	gap: 16px;
	padding: 16px;
	background-color: #f7f8fa;
	border-radius: 8px;
	border: 1px solid #e9ecef;
}

.info-item {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 8px 12px;
	background-color: #ffffff;
	border-radius: 6px;
	transition: all 0.25s ease;
	border: 1px solid transparent;
}

.info-item:hover {
	border-color: var(--color-primary);
	box-shadow: 0 2px 8px rgba(var(--color-primary-rgb), 0.1);
}

.info-icon {
	font-size: 18px;
}

.info-select {
	min-width: 150px;
	border: none;
}

.info-picker {
	padding: 6px 12px;
	cursor: pointer;
	color: #2c3e50;
	font-weight: 500;
	border-radius: 4px;
	transition: all 0.25s ease;
}

.info-picker:hover {
	background-color: var(--color-bg-active);
	color: var(--color-primary);
}

.deadline-overdue {
	color: #e74c3c;
	font-weight: 600;
}

</style>

<!-- 无 scoped 样式块，用于覆盖子组件样式（兼容小程序） -->
<style lang="scss">
/* TaskInfo - uni-datetime-picker 样式优化 */
.task-info .uni-date-x {
	color: var(--color-primary);
	font-weight: 500;
}

.task-info .uni-date-x:hover {
	color: var(--color-primary-dark);
}

/* TaskInfo - uni-data-select 样式优化 */
.task-info .uni-stat__select {
	border-color: transparent;
}

.task-info .uni-select:hover {
	border-color: var(--color-primary);
}

.task-info .uni-stat__actived .uni-select__input-text {
	color: var(--color-primary);
	font-weight: 500;
}
</style>
