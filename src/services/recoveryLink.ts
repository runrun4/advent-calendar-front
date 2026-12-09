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
  /**
   * リカバリーリンクから来たかもしれない、という合図(ハッシュの type=recovery、
   * 再読込用の印、PASSWORD_RECOVERY 受信)。URL は利用者が自由に書けるので、
   * これだけでは変更フォームを出さない。「確認中」にして裏付けを待つためのもの。
   */
  evidence: boolean
  /** Supabase が PASSWORD_RECOVERY を発行した(クライアントがトークンを検証済み)。裏付けになる。 */
  eventSeen: boolean
  /** メールのリンク自体が期限切れ・不正だった場合 true */
  linkError: boolean
}

const EMPTY: RecoveryLinkState = {
  onResetPath: false,
  evidence: false,
  eventSeen: false,
  linkError: false,
}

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
    eventSeen: false,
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

/** 再設定画面以外(登録確認メールの期限切れ等)に着地したリンクエラーか */
export function hasGenericLinkError(): boolean {
  return state.linkError && !state.onResetPath
}

/** Supabase が PASSWORD_RECOVERY を発行済みか(URL の文字列ではない裏付け) */
export function hasRecoveryEventSeen(): boolean {
  return state.eventSeen
}

/**
 * リカバリーの印(amr の recovery)を信用する期間(秒)。GoTrue はトークン更新のたびに
 * セッションの amr を引き継ぐので、印はログアウトまで残る。リンクを開いた時刻
 * (timestamp)がこの期間を過ぎた印は、変更フォームの根拠にしない。
 */
export const RECOVERY_MAX_AGE_SECONDS = 60 * 60

/** 端末の時計のずれを許す幅(秒) */
const CLOCK_SKEW_SECONDS = 5 * 60

/**
 * セッションがリカバリーリンクで作られたものか。GoTrue はリカバリーで発行した
 * アクセストークンの amr に method=recovery を付ける。通常ログインのセッションには付かない。
 * 再読込後は PASSWORD_RECOVERY が再発行されないので、こちらで裏付ける。
 * ただし印は更新後も残るため、timestamp が RECOVERY_MAX_AGE_SECONDS 以内のものだけ認める。
 */
export function isRecoverySession(
  session: { access_token?: string } | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  const token = session?.access_token
  if (!token) return false
  try {
    const payload = token.split('.')[1]
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'))
    const amr = (JSON.parse(json) as { amr?: unknown }).amr
    return (
      Array.isArray(amr) &&
      amr.some(
        (entry) => {
          if (typeof entry !== 'object' || entry === null) return false
          const { method, timestamp } = entry as {
            method?: unknown
            timestamp?: unknown
          }
          if (method !== 'recovery' || typeof timestamp !== 'number') {
            return false
          }
          const age = nowMs / 1000 - timestamp
          return age <= RECOVERY_MAX_AGE_SECONDS && age >= -CLOCK_SKEW_SECONDS
        },
      )
    )
  } catch {
    return false
  }
}

/** PASSWORD_RECOVERY を受信した。どの画面にいても再設定画面へ誘導する。 */
export function markRecoveryEvent(): void {
  writeStoredFlag(true)
  state = { ...state, evidence: true, eventSeen: true }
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
