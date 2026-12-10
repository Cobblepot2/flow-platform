export interface CodeHostClient {
  findProject(projectId: number): Promise<{ id: number; path: string; defaultBranch: string }>
}

export interface WebhookParser<Event> {
  parse(payload: unknown): Event | null
}
