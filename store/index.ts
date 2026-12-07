import { createStore } from 'vuex'
import app from './modules/app'
import error from './modules/error'
import user from './modules/user'
import task from './modules/task'

const modules = { app, error, user, task }
export type RootState = { [Name in keyof typeof modules]: (typeof modules)[Name]['state'] }

const store = createStore<RootState>({ modules })
export default store
