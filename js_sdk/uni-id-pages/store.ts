import type { App } from 'vue'
import * as uniIdPagesStore from '@/uni_modules/uni-id-pages/common/store'

export function initUniIdPageStore(app: App): void {
	app.config.globalProperties.$uniIdPagesStore = uniIdPagesStore
}
