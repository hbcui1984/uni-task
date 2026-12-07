import type { NativeElements } from '@vue/runtime-dom'

export namespace JSX {
  // uni-app compiles button attributes before rendering a platform element.
  export interface IntrinsicElements extends Omit<NativeElements, 'button'> {
    button: Omit<NativeElements['button'], 'type'> & {
      type?: 'primary' | 'default' | 'warn' | 'button' | 'reset' | 'submit'
    }
    [name: string]: unknown
  }
}
