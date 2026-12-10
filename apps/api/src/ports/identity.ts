export interface ExternalIdentity {
  openId: string
  unionId?: string | null
  name: string
  email?: string | null
  avatarUrl?: string | null
}

export interface IdentityProvider {
  getAuthorizeUrl(state: string): string
  exchangeCode(code: string): Promise<ExternalIdentity>
}
