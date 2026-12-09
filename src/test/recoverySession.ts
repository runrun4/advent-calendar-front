/** テスト用に、amr を持つ(署名なしの)アクセストークン入りセッションを作る */
function fakeJwt(method: string): string {
  const encode = (value: unknown) =>
    btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return `${encode({ alg: 'HS256' })}.${encode({ amr: [{ method, timestamp: 1 }] })}.sig`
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

export const normalSessionResult = { data: { session: normalSession }, error: null }
export const recoverySessionResult = { data: { session: recoverySession }, error: null }
