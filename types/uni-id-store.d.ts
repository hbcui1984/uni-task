export interface UserInfo {
  _id?: string
  username?: string
  nickname?: string
  mobile?: string
  email?: string
  avatar_file?: { url: string } | null
  role?: string[]
  permission?: string[]
}

export const store: { hasLogin: boolean; userInfo: UserInfo }
export const mutations: {
  loginSuccess(options?: { showToast?: boolean; toastText?: string; autoBack?: boolean }): void
  logout(): Promise<void>
  updateUserInfo(data?: Partial<UserInfo>): Promise<void>
  setUserInfo(data?: UserInfo, options?: { cover: boolean }): UserInfo | undefined
}
