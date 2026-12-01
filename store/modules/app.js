import {
	uniAdminCacheKey
} from '../constants.js'
import { normalizeSkin, skinVariables, skins } from '@/common/theme.js'
import { applyTabBarTheme } from '@/common/tabbar-theme.js'

// #ifndef VUE3
const statConfig = require('uni-stat-config').default || require('uni-stat-config');
// #endif

export default {
	namespaced: true,
	state: {
		inited: false,
		navMenu: [],
		routes: [],
		theme: normalizeSkin(uni.getStorageSync(uniAdminCacheKey.theme)),
		// #ifndef VUE3
		appName: process.env.VUE_APP_NAME || '',
		appid: statConfig && statConfig.appid || '',
		// #endif
		// #ifdef VUE3
		appName: process.env.UNI_APP_NAME || '',
		appid: process.env.UNI_APP_ID || ''
		// #endif
	},
	mutations: {
		SET_APP_NAME: (state, appName) => {
			state.appName = appName
		},
		SET_NAV_MENU: (state, navMenu) => {
			state.inited = true
			state.navMenu = navMenu
		},
		SET_ROUTES: (state, routes) => {
			state.routes = routes
		},
		SET_THEME: (state, name) => {
			const theme = normalizeSkin(name)
			// #ifdef H5
			for (const [key, value] of Object.entries(skinVariables[theme])) {
				document.documentElement.style.setProperty(key, value)
			}
			document.body.setAttribute('data-theme', theme)
			// #endif
			uni.setStorageSync(uniAdminCacheKey.theme, theme)
			state.theme = theme
		}
	},
	actions: {
		toggleTheme({ state, commit }) {
			const names = Object.keys(skins)
			const next = names[(names.indexOf(state.theme) + 1) % names.length]
			commit('SET_THEME', next)
			return applyTabBarTheme(next)
		},
		init({
			commit,
			dispatch
		}) {
			// 初始化获取用户信息
			dispatch('user/getUserInfo', null, {
				root: true
			})
		},
		setAppName({
			commit
		}, appName) {
			commit('SET_APP_NAME', appName)
		},
		setRoutes({
			commit
		}, routes) {
			commit('SET_ROUTES', routes)
		}
	}
}
