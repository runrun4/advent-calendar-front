/**
 * パスワード再設定メールのリンクの受け取り口。
 *
 * このアプリはルーターを持たないため、起動時(main.tsx、レンダリング前)に
 * 一度だけ URL を解析する。Supabase のクライアントは非同期で URL の
 * ハッシュを消費する(トークンの取り込み・消去)ので、後から読めなくなる
 * 情報(type=recovery、エラー)はここで先に控える。
 *
 * リンクの着地先は `/auth/reset-password` とは限らない(Supabase の
 * Redirect URLs に無い origin から申請すると Site URL の `/` に着地する)ため、
 * パスに関係なくハッシュの `type=recovery` / `error_code` を見る。
 */

export const RESET_PASSWORD_PATH = '/auth/reset-password'

/** 再読込してもリカバリー中であることを覚えておく(タブ単位) */
const RECOVERY_STORAGE_KEY = 'rr_password_recovery'

type RecoveryLinkState = {
  /** `/auth/reset-password` を開いている */
  onResetPath: boolean
  /** リカバリーで来た証拠がある(type=recovery、または PASSWORD_RECOVERY 受信) */
  evidence: boolean
  /** メールのリンク自体が期限切れ・不正だった場合 true */
  linkError: boolean
}

const EMPTY: RecoveryLinkState = { onResetPath: false, evidence: false, linkError: false }

let state: RecoveryLinkState = EMPTY
const listeners = new Set<() => void>()

function readStoredFlag(): boolean {
  try {
    return window.sessionStorage.getItem(RECOVERY_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

function writeStoredFlag(on: boolean) {
  try {
    if (on) window.sessionStorage.setItem(RECOVERY_STORAGE_KEY, '1')
    else window.sessionStorage.removeItem(RECOVERY_STORAGE_KEY)
  } catch {
    // sessionStorage が使えない環境では再読込での復帰を諦める
  }
}

export function captureRecoveryLinkFromUrl(): void {
  if (typeof window === 'undefined') return
  const { pathname, hash, search } = window.location
  const onResetPath = pathname.replace(/\/+$/, '') === RESET_PASSWORD_PATH
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  const query = new URLSearchParams(search)

  const hashRecovery = params.get('type') === 'recovery'
  if (hashRecovery) writeStoredFlag(true)

  const linkError =
    params.has('error_code') ||
    (onResetPath &&
      (params.has('error') || query.has('error') || query.has('error_code')))

  state = {
    onResetPath,
    evidence: hashRecovery || readStoredFlag(),
    linkError,
  }
}

/** 再設定画面を出すべきか(パス・リカバリーの証拠・リンクエラーのどれか) */
export function isRecoveryRoute(): boolean {
  return state.onResetPath || state.evidence || state.linkError
}

/** リカバリーリンク経由で来た証拠があるか。無ければ変更フォームは出さない。 */
export function hasRecoveryEvidence(): boolean {
  return state.evidence
}

export function hasRecoveryLinkError(): boolean {
  return state.linkError
}

/** PASSWORD_RECOVERY を受信した。どの画面にいても再設定画面へ誘導する。 */
export function markRecoveryEvent(): void {
  writeStoredFlag(true)
  state = { ...state, evidence: true }
  listeners.forEach((listener) => listener())
}

export function subscribeRecovery(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** 再設定画面を抜けるとき。URL を `/` に戻して再読込でも戻らないようにする。 */
export function leaveRecoveryRoute(): void {
  state = EMPTY
  writeStoredFlag(false)
  if (typeof window !== 'undefined') {
    window.history.replaceState(null, '', '/')
  }
  listeners.forEach((listener) => listener())
}
