import type { ProjectRow, TaskUser } from './task-types'

export type ProjectText = Pick<ProjectRow, 'name' | 'description'>

export type InviteProject = Pick<ProjectRow, '_id' | 'name' | 'description'> & {
  role: '' | 'manager' | 'member'
}

export interface ProjectMemberRow extends Pick<TaskUser, '_id' | 'nickname'> {
  join_project: boolean
  role_in_project: '管理员' | '成员' | null
}

interface ProjectError {
  errCode: string
  errMsg: string
}

type ProjectResult<T extends object> = ({ errCode: 0 } & T) | ProjectError
type ProjectMutationResult = ProjectResult<{ errMsg: string }>
type ProjectMembersResult =
  | { errCode?: 0; members: string[]; userList: ProjectMemberRow[] }
  | (ProjectError & { errCode: 'PARAM_IS_NULL' | 'PERMISSION_DENIED' })

export interface ProjectApi {
  createProject(input: ProjectText): Promise<ProjectResult<{ id: string }>>
  updateProject(projectId: string, input: Partial<Pick<ProjectRow, 'name' | 'description' | 'cover'>>): Promise<ProjectMutationResult>
  deleteProject(projectId: string): Promise<ProjectMutationResult>
  toggleArchive(projectId: string, archived?: boolean): Promise<ProjectResult<{ errMsg: string; data: { archived: boolean } }>>
  getAllUsersWithMemberStatus(projectId: string): Promise<ProjectMembersResult>
  addMember(projectId: string, userId: string): Promise<ProjectMutationResult>
  removeMember(projectId: string, userId: string): Promise<ProjectMutationResult>
  getInviteCode(projectId: string): Promise<ProjectResult<{ data: { code: string; expiresAt: number | null } }>>
  regenerateInviteCode(projectId: string): Promise<ProjectResult<{ data: { code: string; expiresAt: number } }>>
  getInviteProject(code: string): Promise<ProjectResult<{ data: InviteProject }>>
  joinByInviteCode(code: string, expectedProjectId: string): Promise<ProjectResult<{ data: InviteProject }>>
}

export type ClientDbResult<T> = { result: T }

export interface ProjectListSlot {
  data?: ProjectRow[]
  loading: boolean
  error?: { message?: string } | '' | null
}
