/** テスト用に、amr を持つ(署名なしの)アクセストークン入りセッションを作る */
function fakeJwt(
  method: string,
  timestamp: number = Math.floor(Date.now() / 1000),
): string {
  const encode = (value: unknown) =>
    btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return `${encode({ alg: 'HS256' })}.${encode({ amr: [{ method, timestamp }] })}.sig`
}

/** 通常ログイン(パスワード)のセッション */
export const normalSession = {
  user: { id: 'u1' },
  access_token: fakeJwt('password'),
}

/** リカバリーリンクで確立されたセッション(amr に recovery) */
export const recoverySession = {
  user: { id: 'u1' },
  access_token: fakeJwt('recovery'),
}

/** 30日前にリカバリーリンクで作られ、ログアウトされないまま残っているセッション */
export const staleRecoverySession = {
  user: { id: 'u1' },
  access_token: fakeJwt('recovery', Math.floor(Date.now() / 1000) - 30 * 24 * 60 * 60),
}

export const normalSessionResult = { data: { session: normalSession }, error: null }
export const recoverySessionResult = { data: { session: recoverySession }, error: null }
export const staleRecoverySessionResult = { data: { session: staleRecoverySession }, error: null }
