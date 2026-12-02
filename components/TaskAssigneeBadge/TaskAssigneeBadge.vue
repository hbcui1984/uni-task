<template>
	<view class="assignee" :title="label" :aria-label="'负责人：' + label" @click.stop="$emit('click')">
		<image v-if="person && person.avatar && person.avatar !== failedAvatar" :key="person.avatar" class="assignee-avatar-small"
			:src="person.avatar" mode="aspectFill" @error="failedAvatar = person.avatar" />
		<text v-else-if="person" class="assignee-avatar-small assignee-initial"
			:style="{ backgroundColor: person.color }">{{ person.initial }}</text>
		<uni-icons v-else type="person" size="14" :color="skin.primary" />
	</view>
</template>

<script>
	import { getAssigneeId, getAvatarColor } from '@/utils/task.js'

	export default {
		props: {
			assignee: { type: [Array, String], default: null },
			members: { type: Array, required: true }
		},
		emits: ['click'],
		data() {
			return { failedAvatar: '' }
		},
		computed: {
			person() {
				const id = getAssigneeId(this.assignee)
				if (!id) return null
				const user = Array.isArray(this.assignee) ? this.assignee[0] : null
				const member = this.members.find(item => item.value === id)
				const name = (user?.realname || user?.real_name || user?.nickname || user?.username || user?.mobile || member?.text || '').trim() || '未知用户'
				return {
					name,
					avatar: member?.avatar || user?.avatar_file?.url,
					initial: Array.from(name)[0],
					color: getAvatarColor(name)
				}
			},
			label() {
				return this.person?.name || '未分配'
			}
		}
	}
</script>

<style scoped>
	.assignee {
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 36px;
		height: 36px;
		border-radius: 50%;
		background-color: var(--color-bg-active);
		cursor: pointer;
	}
	.assignee:hover { background-color: var(--color-primary-soft); }
	.assignee-avatar-small {
		width: 24px;
		height: 24px;
		border-radius: 50%;
		overflow: hidden;
	}
	.assignee-initial {
		display: flex;
		align-items: center;
		justify-content: center;
		font: 600 12px/1 system-ui, "PingFang SC", "Microsoft YaHei", sans-serif;
		color: #fff;
	}
</style>
