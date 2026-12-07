export type DateValue = Date | number | string | null | undefined

export interface TaskUser {
  _id: string
  nickname?: string
  avatar?: string | null
  avatar_file?: { url?: string } | null
}

export interface MemberOption {
  value: string
  text: string
  avatar?: string | null
  realName?: string
}

// 任务表存用户 ID，联表读取时返回用户数组。两种形态都可能传进任务组件。
export type Assignee = string | TaskUser[] | null | undefined

export interface TaskAttachment {
  name?: string
  url?: string
  path?: string
  fileID?: string
  extname?: string
  size?: number
  type?: string
}

export interface TaskGroup {
  _id: string
  name: string
  order?: number
  project_id?: string
  archived?: boolean
  archived_date?: DateValue
}

export interface TaskRow {
  _id: string
  title: string
  status: number
  project_id?: string
  group_id?: string | TaskGroup[] | null
  parent_id?: string | null
  assignee?: Assignee
  completion_uid?: Assignee
  deadline?: DateValue
  priority?: number
  order?: number
  content?: string
  attachments?: TaskAttachment[]
  completion_date?: DateValue
  create_date?: DateValue
  subtaskCount?: { total: number; completed: number }
}

export interface ProjectCover {
  url: string
  name: string
  size: number
}

export interface ProjectRow {
  _id: string
  name: string
  description?: string
  managers?: string[] | null
  members?: string[] | null
  cover?: ProjectCover | null
  archived?: boolean
  archived_date?: DateValue
}

export type ValueEvent<T> = { detail: { value: T } }

export interface PopupHandle {
  open(type?: string): void
  close(): void
}

export interface FormHandle<T> {
  setRules(rules: Record<string, unknown>): void
  submit(): Promise<T>
}

export interface DatabaseListHandle {
  loadData(options?: { clear?: boolean }, callback?: () => void): void
}
