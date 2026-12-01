<script>
	import {
		mapActions,
		mapMutations
	} from 'vuex'
	import {
		version
	} from './package.json'
	import {
		uniAdminCacheKey
	} from './store/constants.js'
	import uploadFileForExtStorage from "@/js_sdk/ext-storage/uploadFileForExtStorage.js"
	export default {
		created() {
			this.clear = undefined
		},
		methods: {
			...mapMutations('app', ['SET_THEME']),
			...mapActions({
				init: 'app/init'
			}),
			clearPlatform() {
				const keysOfPlatform = uni.getStorageInfoSync().keys.filter(key => key.indexOf('platform') > -1)
				keysOfPlatform.length && keysOfPlatform.forEach(key => uni.removeStorageSync(key))
			}
		},
		onPageNotFound(msg) {
			uni.redirectTo({
				url: '/pages/error/404'
			})
		},
		onLaunch: function() {
			// #ifdef H5
			console.log(
				`%c uni-task %c v${version} `,
				'background:#35495e ; padding: 1px; border-radius: 3px 0 0 3px;  color: #fff',
				'background:#42b983 ;padding: 1px; border-radius: 0 3px 3px 0;  color: #fff; font-weight: bold;'
			)
			// #endif
			// #ifdef H5
			// 此处为强制用户必须登录才能访问其他页面，如果需要部分页面不登录也能访问，需要在此过滤这些页面不执行下面的代码或直接注释掉此代码
			// let uni_id_token_expired = uni.getStorageSync("uni_id_token_expired");
			// if (!uni_id_token_expired || uni_id_token_expired < Date.now()) {
			// 	uni.reLaunch({
			// 		url: config.login.url
			// 	})
			// }
			// #endif
			// 线上示例使用
			// console.log('%c uni-app官方团队诚邀优秀前端工程师加盟，一起打造更卓越的uni-app & uniCloud，欢迎投递简历到 hr2013@dcloud.io', 'color: red');
			console.log('App Launch')
			if (this.$uniIdPagesStore.store.hasLogin) {
				this.init()
			}

			// 登录成功回调
			uni.$on('uni-id-pages-login-success', () => {
				this.init()
			})

			// theme
			this.SET_THEME(uni.getStorageSync(uniAdminCacheKey.theme) || 'default')

			// 设置 uniCloud.uploadFile 默认上传的云存储供应商
			uploadFileForExtStorage.init({
				provider: "unicloud", // provider代表默认上传到哪，可选项 "unicloud" 内置存储; "extStorage" 扩展存储;
				domain: "cdn.example.com", //【重要】这里需要改成你开通扩展存储时绑定的自定义域名）
				fileID2fileURL: true, // 将fileID转成fileURL，方便兼容老项目
				// 获取上传参数的函数
				uploadFileOptions: async (event) => {
					// ext-storage-co 是你自己写的云对象，参考代码：https://doc.dcloud.net.cn/uniCloud/ext-storage/dev.html#getuploadfileoptions
					const uniCloudStorageExtCo = uniCloud.importObject("ext-storage-co");
					return await uniCloudStorageExtCo.getUploadFileOptions(event);
				}
			});
		},
		onShow: function() {
			console.log('App Show')
			this.clear = setInterval(() => this.clearPlatform(), 15 * 60 * 1000)
		},
		onHide: function() {
			console.log('App Hide')
			this.clear && clearInterval(this.clear)
		}
	}
</script>

<style lang="scss">
	@import '@/common/uni.css';
	@import '@/common/theme.scss';
	@import '@/common/global.scss';
	@import '@/common/uni-task.css';

	/* ===== 优先级颜色全局变量（各组件统一引用 var()） ===== */
	page {
		--priority-0-color: #6b7280;  /* 较低 - 灰 */
		--priority-0-bg:    #f3f4f6;
		--priority-1-color: #3b82f6;  /* 普通 - 蓝 */
		--priority-1-bg:    #eff6ff;
		--priority-2-color: #d97706;  /* 较高 - 琥珀 */
		--priority-2-bg:    #fef3c7;
		--priority-3-color: #dc2626;  /* 最高 - 红 */
		--priority-3-bg:    #fee2e2;
	}

	@mixin global-buttons {
		&[type="primary"] {
			border-width: 0;
			border-color: var(--color-primary);

			&, &[loading] {
				background-color: var(--color-primary);
				color: var(--color-white);
			}
			&:hover {
				background-color: var(--color-primary-dark);
				box-shadow: 0 4px 14px rgba(var(--color-primary-rgb), 0.3);
				transform: translateY(-2px);
			}
			&.button-hover {
				background-color: var(--color-primary);
			}
			&:active {
				background-color: var(--color-primary-darker);
				color: var(--color-white);
				transform: translateY(0);
			}
			&[plain], &[plain][loading] {
				background-color: transparent;
				color: var(--color-primary);
				border: 1px solid var(--color-primary);
			}
			&[plain]:hover, &[plain]:active, &[plain].button-hover {
				background-color: var(--color-bg-hover);
				border-color: var(--color-primary-dark);
				color: var(--color-primary-dark);
			}
			&[disabled] {
				background-color: var(--color-primary);
				color: var(--color-white);
				box-shadow: none;
				transform: none;
			}
			&[plain][disabled] {
				background-color: transparent;
				border-color: var(--color-primary);
				color: var(--color-primary);
			}
		}

		&[type="default"] {
			transition: var(--transition-base);
			&:not([disabled]):hover,
			&:not([disabled]).button-hover {
				background-color: var(--color-bg-hover);
				border-color: var(--color-primary);
				color: var(--color-primary);
			}
		}

		&[type="warn"] {
			border-width: 0;
			border-color: $uni-color-error;
			&, &[loading], &[disabled] { background-color: $uni-color-error; }
			&[plain], &[plain][loading] {
				background-color: transparent;
				border: 1px solid $uni-color-error;
				color: $uni-color-error;
			}
			&.button-hover { background-color: darken($uni-color-error, 10%); }
			&[plain].button-hover {
				background-color: transparent;
				border-color: darken($uni-color-error, 10%);
				color: darken($uni-color-error, 10%);
			}
		}
	}

	/* WebView 用一个 body 标签权重压过框架后加载的 uni-button 同态规则。 */
	/* #ifdef H5 || APP */
	body uni-button { @include global-buttons; }
	/* #endif */
	/* #ifndef H5 || APP */
	button { @include global-buttons; }
	/* #endif */

	/* ===== 框架控件主题 ===== */

	/* Picker 选择器 */
	.uni-picker-container .uni-picker-highlight,
	.uni-picker__container .uni-picker__highlight,
	.uni-picker-view-indicator {
		border-color: rgba(var(--color-primary-rgb), 0.3);
	}

	.uni-picker-view-wrapper .uni-picker-view-indicator {
		border-color: rgba(var(--color-primary-rgb), 0.2);
	}

	/* 系统 picker 的确认按钮可以带行内颜色。 */
	.uni-picker-action-confirm,
	.uni-picker__action-confirm,
	.uni-system-picker-action-btn,
	.uni-system-picker-action .confirm {
		color: var(--color-primary) !important;
	}

	.uni-picker-item-selected,
	.picker-item-selected,
	.uni-system-picker-wrapper .uni-system-picker-item.selected,
	.uni-picker__wrapper .uni-picker__item.selected,
	.uni-picker-view-column .selected {
		color: var(--color-primary);
	}

	/* uni-data-select 下拉选中项 */
	.uni-stat-select-item-active,
	.uni-select .uni-select__selector .uni-select__selector-item.active,
	.uni-select .uni-select__selector .uni-select__selector-item:hover {
		color: var(--color-primary);
		background-color: var(--color-bg-hover);
	}

	/* uni-data-picker 选中项样式 */
	.uni-data-pickerview .selected-item-active {
		border-bottom-color: var(--color-primary);
	}

	.uni-data-pickerview .selected-item-text {
		color: var(--color-primary);
	}

	.uni-data-pickerview .check {
		border-color: var(--color-primary);
	}

	.uni-data-pickerview .item:hover {
		background-color: var(--color-bg-hover);
	}

	.uni-data-pickerview .item.active,
	.uni-data-pickerview .item.selected {
		background-color: var(--color-bg-hover);
		color: var(--color-primary);
	}

	/* uni-datetime-picker 日期选择器 */
	.uni-datetime-picker .uni-date-changed,
	.uni-datetime-picker .uni-date-btn--ok,
	.uni-datetime-picker-btn .uni-datetime-picker-btn-text {
		color: var(--color-primary);
	}

	/* 原生控件自身的 hover 边框使用 --HOVER-BD-COLOR。 */
	checkbox,
	radio {
		--HOVER-BD-COLOR: var(--color-primary-dark);
	}

	checkbox .uni-checkbox-input,
	radio .uni-radio-input {
		border-color: var(--color-primary);
		border-width: 2px;
	}

	checkbox .uni-checkbox-input {
		transition: all 0.2s ease;
	}

	checkbox .uni-checkbox-input:hover,
	radio .uni-radio-input:hover {
		border-color: var(--color-primary-dark);
		background-color: var(--color-bg-active);
	}

	/* 部分渲染器为选中态设置行内颜色。带 checked 类的实心框需要白色勾。 */
	checkbox .uni-checkbox-input.uni-checkbox-input-checked,
	radio .uni-radio-input.uni-radio-input-checked {
		background-color: var(--color-primary) !important;
		border-color: var(--color-primary) !important;
	}

	checkbox .uni-checkbox-input.uni-checkbox-input-checked:hover {
		background-color: var(--color-primary-dark) !important;
		border-color: var(--color-primary-dark) !important;
	}

	checkbox .uni-checkbox-input svg,
	switch .uni-checkbox-input svg {
		color: var(--color-primary);
		fill: currentColor;
	}

	checkbox .uni-checkbox-input.uni-checkbox-input-checked svg {
		color: var(--color-white) !important;
	}
	/* 没有 checked 类的 H5 勾选图标由 path 的 fill 属性着色。 */
	checkbox .uni-checkbox-input svg path[fill="#007aff"],
	switch .uni-checkbox-input svg path[fill="#007aff"],
	checkbox .uni-checkbox-input.uni-checkbox-input-checked svg path {
		fill: currentColor;
	}

	/* 进度条和滑块的底色由框架写在行内。 */
	.uni-progress-bar,
	slider .uni-slider-handle-wrapper .uni-slider-handle,
	slider .uni-slider-track {
		background-color: var(--color-primary) !important;
	}

	/* uni-popup 弹窗 */
	.uni-popup-dialog__btn--default-confirm,
	.uni-popup__btn--primary {
		color: var(--color-primary);
	}

	/* 通用选中状态 */
	.is-checked,
	.is-active,
	.is-selected {
		color: var(--color-primary);
		border-color: var(--color-primary);
	}

	/* ===== H5 原生 picker 组件样式 ===== */
	/* picker 选中行高亮文字颜色 */
	.uni-picker-view-content .uni-picker-view-mask-bottom,
	.uni-picker-view-content .uni-picker-view-mask-top {
		background: linear-gradient(180deg, rgba(255,255,255,0.9), rgba(255,255,255,0.4));
	}

	/* picker 弹窗中选中项的文字颜色 */
	uni-picker-view-column .uni-picker-view-column {
		color: #333;
	}

	/* #ifdef H5 */
	/* picker-view 中当前选中项 */
	.uni-picker-view-column > div > div {
		color: inherit;
	}
	uni-picker-view-column > div > div[style*="color"] {
		color: inherit !important;
	}

	/* 选中行的样式 - 通过 indicator 区域内的文字变色 */
	.uni-picker-view-wrapper .uni-picker-view-group .uni-picker-view-content > div {
		transition: color 0.2s;
	}
	/* #endif */
</style>
