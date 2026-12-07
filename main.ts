import { createSSRApp } from 'vue'
import App from './App.vue'
import store from './store'
import { skinMixin } from './common/theme'
import { initUniIdPageStore } from './js_sdk/uni-id-pages/store'

export function createApp() {
	// #ifdef H5
	// 旧版分享链接把加入页放在 hash 中，进入 History 路由前先转成路径。
	if (typeof window !== 'undefined') {
		const invite = window.location.hash.match(/^#(\/pages\/opendb-projects\/join\?code=[A-Za-z0-9]{6})$/)
		if (invite) window.history.replaceState(window.history.state, '', invite[1])
	}
	// #endif
	const app = createSSRApp(App)
	// 根组件启动时会读取登录态和主题，返回应用实例前先装好这些依赖。
	app.use(store)
	app.mixin(skinMixin)
	initUniIdPageStore(app)
	return { app }
}
