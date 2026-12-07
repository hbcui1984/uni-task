<!--
 * 编辑任务页面
 *
 * 功能说明：
 * - 编辑任务基本信息（标题、描述）
 * - 由 schema2code 生成的基础页面
 * - 注：大部分任务编辑功能已集成到任务详情页
 *
 * 路由：/pages/opendb-task/edit?id={taskId}&pid={projectId}
-->
<template>
<view class="form-page" :style="skinStyle">
	<view class="uni-container" style="max-width: 1200px;margin: 15px auto;">
		<uni-forms ref="form" :value="formData" validate-trigger="submit" err-show-type="toast" :label-position="isWideScreen ? 'left' : 'top'" :label-width="isWideScreen ? '75px' : 0">
			<uni-forms-item name="title" label="标题">
				<uni-easyinput :primary-color="skin.primary" placeholder="任务标题" v-model="formData.title" trim="both" />
			</uni-forms-item>
			<uni-forms-item name="content" label="任务详情">
				<textarea placeholder="这里可输入详细描述" @input="bindContentInput"
					class="uni-textarea-border" :value="formData.content" trim="right"></textarea>
			</uni-forms-item>

			<view class="uni-button-group">
				<button type="primary" class="uni-button" @click="submit">提交</button>
				<button class="uni-button" @click="back">返回</button>
			</view>
		</uni-forms>
	</view>
</view>
</template>

<script lang="ts">
	import { defineComponent } from 'vue'
	import type { FormHandle, TaskRow, ValueEvent } from '@/common/task-types'
	import { validator } from '@/js_sdk/validator/opendb-task'
	import { responsiveMixin } from '@/utils/responsive'

	type TaskEditFields = Pick<TaskRow, 'title' | 'content'>
	type TaskEditForm = TaskEditFields & { assignee?: string | null }

	const db = uniCloud.database();
	const dbCollectionName = 'opendb-task';

	export default defineComponent({
		mixins: [responsiveMixin],
		data() {
			const formData: TaskEditForm = { title: '', content: '' }
			return {
				formData,
				formDataId: '',
				rules: {
					title: validator.title,
					content: validator.content,
					assignee: validator.assignee
				}
			}
		},
		onLoad({ id }: { id?: string }) {
			if (!id) return
			this.formDataId = id
			this.getDetail(id)
		},
		onReady() {
			const form = this.$refs.form as FormHandle<TaskEditFields> | undefined
			form?.setRules(this.rules)
		},
		methods: {
			bindContentInput(event: Event | ValueEvent<string>): void {
				if ('detail' in event && typeof event.detail?.value === 'string') {
					this.formData.content = event.detail.value
				}
			},

			/**
			 * 触发表单提交
			 */
			submit(): void {
				const form = this.$refs.form as FormHandle<TaskEditFields> | undefined
				if (!form || !this.formDataId) return
				uni.showLoading({
					mask: true
				})
				form.submit().then((res) => {
					this.submitForm(res)
				}).catch(() => {
					uni.hideLoading()
				})
			},

			submitForm(value: TaskEditFields): void {
				// 使用 uni-clientDB 提交数据
				db.collection(dbCollectionName).doc(this.formDataId).update(value).then(() => {
					uni.showToast({
						icon: 'success',
						title: '修改成功'
					})
					// 尝试通知上一页刷新数据
					try {
						this.getOpenerEventChannel().emit('refreshData')
					} catch (e) {
					}
					// 返回上一页
					setTimeout(() => {
						uni.navigateBack({
							fail: () => {
								// 如果返回失败，使用 history.back
								history.back()
							}
						})
					}, 500)
				}).catch((err: { message?: string }) => {
					uni.showModal({
						content: err.message || '请求服务失败',
						showCancel: false
					})
				}).finally(() => {
					uni.hideLoading()
				})
			},
			
			back() {
				uni.navigateBack()
			},
			
			
			/**
			 * 获取表单数据
			 * @param {string} id
			 */
			getDetail(id: string): void {
				uni.showLoading({
					mask: true
				})
				db.collection(dbCollectionName).doc(id).field('title,content,assignee').get().then(({ result }: { result: { data: TaskEditForm[] } }) => {
					const data = result.data[0]
					if (data) {
						this.formData = data
					}
				}).catch((err: { message?: string }) => {
					uni.showModal({
						content: err.message || '请求服务失败',
						showCancel: false
					})
				}).finally(() => {
					uni.hideLoading()
				})
			}
		}
	})
</script>

<style>
	/* #ifdef H5 */
	.form-page { display: contents; }
	page {
	/* #endif */
	/* #ifndef H5 */
	.form-page {
		display: flow-root;
	/* #endif */
		background: linear-gradient(to bottom, var(--color-primary-faint), #f7f8fa);
		min-height: 100vh;
	}

	.uni-container {
		max-width: 480px;
		margin: 20px auto;
		background-color: #ffffff;
		border-radius: 12px;
		box-shadow: 0 4px 14px rgba(var(--color-primary-rgb), 0.1);
		padding: 24px 20px;
	}

	/* PC 端优化 */
	@media screen and (min-width: 768px) {
		.uni-container {
			max-width: 680px;
			margin: 32px auto;
			padding: 32px 40px;
			border-radius: 16px;
		}
	}

	@media screen and (min-width: 1200px) {
		.uni-container {
			max-width: 800px;
			margin: 40px auto;
			padding: 40px 56px;
			border-radius: 18px;
		}
	}

	.uni-input-border,
	.uni-textarea-border {
		width: 100%;
		font-size: 14px;
		color: #2c3e50;
		border: 1px solid #e9ecef;
		border-radius: 6px;
		box-sizing: border-box;
		transition: all 0.25s ease;
	}

	.uni-input-border:focus,
	.uni-textarea-border:focus {
		outline: none;
		border-color: var(--color-primary);
		box-shadow: 0 0 0 3px rgba(var(--color-primary-rgb), 0.1);
	}

	.uni-input-border {
		padding: 0 10px;
		height: 35px;
	}

	.uni-textarea-border {
		padding: 10px;
		height: 80px;
	}

	.uni-button-group {
		margin-top: 50px;
		display: flex;
		justify-content: center;
		gap: 16px;
	}

	@media screen and (min-width: 768px) {
		.uni-button-group {
			margin-top: 56px;
		}
	}

	.uni-button {
		width: 200px;
		padding: 14px 24px;
		font-size: 15px;
		font-weight: 500;
		border-radius: 6px;
		line-height: 1;
		margin: 0;
		transition: all 0.25s ease;
	}

	@media screen and (min-width: 768px) {
		.uni-button {
			width: 220px;
			padding: 16px 28px;
			font-size: 16px;
			border-radius: 8px;
		}
	}

	@media screen and (min-width: 1200px) {
		.uni-button {
			width: 240px;
			padding: 18px 32px;
			font-size: 17px;
			border-radius: 10px;
		}
	}

	/* :deep() 样式已移至无 scoped 块 */
</style>

<!-- 无 scoped 样式块，用于覆盖子组件样式（兼容小程序） -->
<style lang="scss">
/* edit.vue - 主要按钮样式 */
.uni-container button[type="primary"] {
	background-color: var(--color-primary);
	border-color: var(--color-primary);
	color: #ffffff;
}

.uni-container button[type="primary"]:hover {
	background-color: var(--color-primary-dark);
	box-shadow: 0 4px 14px rgba(var(--color-primary-rgb), 0.3);
	transform: translateY(-2px);
}

.uni-container button[type="primary"]:active {
	background-color: var(--color-primary-darker);
	transform: translateY(0);
}

/* edit.vue - uni-easyinput 样式优化 */
.uni-container .uni-easyinput__content {
	border: 1px solid #e9ecef;
	border-radius: 6px;
	transition: all 0.25s ease;
}

.uni-container .uni-easyinput__content:hover {
	border-color: var(--color-primary);
	background-color: var(--color-bg-hover);
}

.uni-container .uni-easyinput__content.is-focused:not(.is-input-error-border) {
	border-color: var(--color-primary);
	box-shadow: 0 0 0 3px rgba(var(--color-primary-rgb), 0.1);
}

/* edit.vue - 清除图标颜色 */
.uni-container .uni-easyinput:not(.uni-easyinput-error) .content-clear-icon {
	color: var(--color-primary) !important;
}

.uni-container .uni-easyinput:not(.uni-easyinput-error) .content-clear-icon:hover {
	color: var(--color-primary-dark) !important;
}
</style>
