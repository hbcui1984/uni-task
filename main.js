import App from './App'
import store from './store'
import { skinMixin } from './common/theme.js'
import {initUniIdPageStore} from './js_sdk/uni-id-pages/store.js'

// #ifdef VUE3
import {createSSRApp} from 'vue'

export function createApp() {
	const app = createSSRApp(App)
	app.use(store)
	app.mixin(skinMixin)
	initUniIdPageStore(app)
	return {app}
}
// #endif
