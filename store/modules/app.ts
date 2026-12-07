import type { Module } from 'vuex'
import { uniAdminCacheKey } from '../constants'
import { normalizeSkin, skinVariables, skins, type SkinName } from '@/common/theme'
import { applyTabBarTheme } from '@/common/tabbar-theme'

interface AppRoute {
	path: string
}

interface NavMenuItem {
	text: string
	path?: string
	children?: NavMenuItem[]
}

interface AppState {
	inited: boolean
	navMenu: NavMenuItem[]
	routes: AppRoute[]
	theme: SkinName
	appName: string
	appid: string
}

const state: AppState = {
	inited: false,
	navMenu: [],
	routes: [],
	theme: normalizeSkin(uni.getStorageSync(uniAdminCacheKey.theme)),
	appName: process.env.UNI_APP_NAME || '',
	appid: process.env.UNI_APP_ID || ''
}

export default {
	namespaced: true,
	state,
	mutations: {
		SET_APP_NAME: (state, appName: string) => {
			state.appName = appName
		},
		SET_NAV_MENU: (state, navMenu: NavMenuItem[]) => {
			state.inited = true
			state.navMenu = navMenu
		},
		SET_ROUTES: (state, routes: AppRoute[]) => {
			state.routes = routes
		},
		SET_THEME: (state, name: unknown) => {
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
			const names = Object.keys(skins) as SkinName[]
			const next = names[(names.indexOf(state.theme) + 1) % names.length]
			commit('SET_THEME', next)
			return applyTabBarTheme(next)
		},
		init({ dispatch }) {
			// 初始化获取用户信息
			dispatch('user/getUserInfo', null, {
				root: true
			})
		},
		setAppName({ commit }, appName: string) {
			commit('SET_APP_NAME', appName)
		},
		setRoutes({ commit }, routes: AppRoute[]) {
			commit('SET_ROUTES', routes)
		}
	}
} satisfies Module<AppState, unknown>
