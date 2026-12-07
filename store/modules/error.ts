import type { Module } from 'vuex'

interface ErrorLog {
    info: string
    err: unknown
    route: string
    time: string | number
}

type ErrorLogInput = Omit<ErrorLog, 'route'> & { route?: string }

const state: { logs: ErrorLog[] } = { logs: [] }

export default {
    namespaced: true,
    state,
    mutations: {
        ADD_ERROR_LOG: (state, log: ErrorLog) => {
            state.logs.unshift(log)
        },
        CLEAR_ERROR_LOG: (state) => {
            state.logs.splice(0)
        }
    },
    actions: {
        add({ commit }, log: ErrorLogInput) {
            if (!log.route) {
                const pages = getCurrentPages()
                if (pages.length) {
                    log.route = pages[pages.length - 1].route
                }
            }
            log.route = '/' + (log.route || '')
            commit('ADD_ERROR_LOG', log)
        },
        clear({ commit }) {
            commit('CLEAR_ERROR_LOG')
        }
    }
} satisfies Module<typeof state, unknown>
