export interface DirectoryPerson {
  openId: string
  unionId: string | null
  name: string
  avatarUrl: string | null
  departments: string[]
  active: boolean
}

export interface DirectorySnapshot {
  appId: string
  people: DirectoryPerson[]
}

export interface DirectorySyncProvider {
  listPeople(): Promise<DirectorySnapshot>
}
