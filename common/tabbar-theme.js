import { normalizeSkin, skins } from './theme.js'

const style = { applied: skins.default.primary }

// pages.json: tabBar.list
const tabs = [
	['pages/opendb-task/myTask', 'me'],
	['pages/opendb-projects/list', 'grid'],
	['pages/task-logs/task-logs', 'notify'],
	['pages/ucenter/ucenter', 'settings']
].map(([route, icon]) => ({ route, icon, applied: 'default' }))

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

async function setIfChanged(target, value, write) {
	if (target.applied === value) return
	try {
		await new Promise((success, fail) => write({ success, fail }))
		target.applied = value
	} catch {
		target.applied = null
	}
}

export function applyTabBarTheme(name) {
	// #ifdef H5 || MP-WEIXIN || APP-PLUS || APP-HARMONY
	const request = ++latestRequest
	queue = queue.then(async () => {
		if (request !== latestRequest || typeof uni === 'undefined' || !isTabPage()) return

		const theme = normalizeSkin(name)
		const selectedColor = skins[theme].primary
		const writes = []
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

function syncTabBar() {
	this.$nextTick(() => applyTabBarTheme(this.$store.state.app.theme))
}

export const tabBarSkin = { onReady: syncTabBar, onShow: syncTabBar }
