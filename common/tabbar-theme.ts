import type { ComponentPublicInstance } from 'vue'
import { normalizeSkin, skins } from './theme'

const style = { applied: skins.default.primary as string | null }

// pages.json: tabBar.list
const tabs = [
	['pages/opendb-task/myTask', 'me'],
	['pages/opendb-projects/list', 'grid'],
	['pages/task-logs/task-logs', 'notify'],
	['pages/ucenter/ucenter', 'settings']
].map(([route, icon]) => ({ route, icon, applied: 'default' as string | null }))

let latestRequest = 0
let queue = Promise.resolve()

function isTabPage() {
	try {
		const pages = getCurrentPages()
		const route = pages[pages.length - 1]?.route?.replace(/^\//, '')
		return tabs.some(tab => tab.route === route)
	} catch {
		return false
	}
}

async function setIfChanged(
	target: { applied: string | null },
	value: string,
	write: (callbacks: { success: () => void; fail: (error: unknown) => void }) => void
) {
	if (target.applied === value) return
	try {
		await new Promise<void>((success, fail) => write({ success, fail }))
		target.applied = value
	} catch {
		// 只让失败的颜色或图标在下次显示底栏时重试。
		target.applied = null
	}
}

export function applyTabBarTheme(name: unknown) {
	// #ifdef H5 || MP-WEIXIN || APP-PLUS || APP-HARMONY
	// 串行写入底栏，连续换肤时跳过排队期间已被替代的请求。
	const request = ++latestRequest
	queue = queue.then(async () => {
		// 路由可能在等待期间变化，普通页面的主题等返回底栏页时同步。
		if (request !== latestRequest || typeof uni === 'undefined' || !isTabPage()) return

		const theme = normalizeSkin(name)
		const selectedColor = skins[theme].primary
		const writes: Promise<void>[] = []
		if (typeof uni.setTabBarStyle === 'function') {
			writes.push(setIfChanged(style, selectedColor, callbacks =>
				uni.setTabBarStyle({ selectedColor, ...callbacks })
			))
		}
		if (typeof uni.setTabBarItem === 'function') {
			tabs.forEach((tab, index) => {
				const suffix = theme === 'default' ? '' : `_${theme}`
				const selectedIconPath = `/static/tabbar/${tab.icon}_active${suffix}.png`
				writes.push(setIfChanged(tab, theme, callbacks =>
					uni.setTabBarItem({ index, selectedIconPath, ...callbacks })
				))
			})
		}
		await Promise.all(writes)
	})
	// #endif
	return queue
}

function syncTabBar(this: ComponentPublicInstance) {
	this.$nextTick(() => applyTabBarTheme(this.$store.state.app.theme))
}

export const tabBarSkin = { onReady: syncTabBar, onShow: syncTabBar }
