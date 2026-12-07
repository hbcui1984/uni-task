import type { Store } from 'vuex'
import type { Skin } from '@/common/theme'
import type { RootState } from '@/store'

declare global {
  interface PageEventChannel {
    emit(event: string, ...args: unknown[]): void
  }

  interface Performance {
    memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number }
  }

  const process: { env: Record<string, string | undefined> }
}

declare module 'vue' {
  interface ComponentCustomOptions {
    onLaunch?(options: UniApp.LaunchOptionsApp): void
    onShow?(): void
    onHide?(): void
    onLoad?(options: Record<string, string | undefined>): void
    onResize?(event: { size: { windowWidth: number; windowHeight: number } }): void
    onReady?(): void
    onUnload?(): void
    onPullDownRefresh?(): void
    onReachBottom?(): void
    onPageNotFound?(options: { path: string }): void
    onNavigationBarButtonTap?(): void
    onBackPress?(options: { from: string }): boolean | void
  }

  interface ComponentCustomProperties {
    $store: Store<RootState>
    $uniIdPagesStore: typeof import('@/uni_modules/uni-id-pages/common/store')
    skin: Skin
    skinStyle: string
    getOpenerEventChannel(): PageEventChannel
  }
}
