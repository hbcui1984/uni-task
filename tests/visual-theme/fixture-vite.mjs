import config from './project.config.js'

// 只替换客户端读取数据的接口，unicloud-db 的插槽和所有页面仍由 uni H5 编译。
export default {
  ...config,
  plugins: [{
    name: 'visual-fixture-cloud',
    enforce: 'pre',
    transform(code, id) {
      if (/\.(?:vue|[jt]s)(?:\?|$)/.test(id) && (!id.includes('/node_modules/') || id.includes('/unicloud-db/'))) {
        if (/\buniCloud\./.test(code)) return code.replace(/\buniCloud\./g, 'globalThis.__visualCloud.')
      }
    }
  }, ...config.plugins]
}
