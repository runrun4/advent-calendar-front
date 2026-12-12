import type { Session, User as SupabaseUser } from '@supabase/supabase-js'
import type { User } from '../types/user'
import { RESET_PASSWORD_PATH } from './recoveryLink'
import { supabase } from './supabase'

function mapUser(supabaseUser: SupabaseUser): User {
  const meta = supabaseUser.user_metadata ?? {}

  return {
    id: supabaseUser.id,
    displayName:
      typeof meta.display_name === 'string' ? meta.display_name : '',
    iconUrl: typeof meta.icon_url === 'string' ? meta.icon_url : null,
    email: supabaseUser.email ?? null,
    isSetupComplete: meta.is_setup_complete === true,
  }
}

export async function getSession(): Promise<Session | null> {
  const { data, error } = await supabase.auth.getSession()
  if (error) throw error
  return data.session
}

export async function getAccessToken(): Promise<string | null> {
  const session = await getSession()
  return session?.access_token ?? null
}

export async function getCurrentUser(): Promise<User | null> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  if (error) throw error
  if (!user) return null
  return mapUser(user)
}

export async function loginWithEmailPassword(
  email: string,
  password: string,
): Promise<User> {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  })
  if (error) throw error
  if (!data.user) throw new Error('ログインに失敗しました')
  return mapUser(data.user)
}

export type RegisterResult =
  | { status: 'signed_in'; user: User }
  /** メール確認が有効で、確認メールのリンクを開くまでログインできない */
  | { status: 'confirmation_required'; email: string }

export async function registerWithEmailPassword(
  email: string,
  password: string,
): Promise<RegisterResult> {
  const trimmed = email.trim()
  const { data, error } = await supabase.auth.signUp({
    email: trimmed,
    password,
  })
  if (error) throw error

  if (!data.session || !data.user) {
    return { status: 'confirmation_required', email: trimmed }
  }

  return { status: 'signed_in', user: mapUser(data.user) }
}

/** 登録確認メールの再送 */
export async function resendSignupConfirmation(email: string): Promise<void> {
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: email.trim(),
  })
  if (error) throw error
}

/** パスワード再設定メールを送る。アカウントの有無は Supabase 側も区別しない。 */
export async function requestPasswordReset(email: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: `${window.location.origin}${RESET_PASSWORD_PATH}`,
  })
  if (error) throw error
}

/** リカバリーセッションで新しいパスワードを設定する */
export async function updatePassword(password: string): Promise<User> {
  const { data, error } = await supabase.auth.updateUser({ password })
  if (error) throw error
  if (!data.user) throw new Error('パスワードの更新に失敗しました')
  return mapUser(data.user)
}

export async function logout(scope?: 'global' | 'local'): Promise<void> {
  const { error } = await supabase.auth.signOut(scope ? { scope } : undefined)
  if (error) throw error
}

/** 個人情報（初回セットアップ）完了をユーザーメタデータに保存 */
export async function completeInitialSetup(
  displayName: string,
  iconUrl?: string | null,
): Promise<User> {
  const { data, error } = await supabase.auth.updateUser({
    data: {
      display_name: displayName,
      is_setup_complete: true,
      ...(iconUrl !== undefined ? { icon_url: iconUrl } : {}),
    },
  })
  if (error) throw error
  if (!data.user) throw new Error('セットアップの保存に失敗しました')
  return mapUser(data.user)
}

export { mapUser }
