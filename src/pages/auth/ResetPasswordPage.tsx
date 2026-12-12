import { useEffect, useState, type FormEvent } from 'react'
import { toAuthErrorMessage } from '../../services/authErrors'
import { getSession, logout, updatePassword } from '../../services/authService'
import {
  hasGenericLinkError,
  hasRecoveryEvidence,
  hasRecoveryEventSeen,
  hasRecoveryLinkError,
  isRecoverySession,
} from '../../services/recoveryLink'
import { supabase } from '../../services/supabase'
import './AuthPage.css'

type ResetPasswordPageProps = {
  /** パスワード更新に成功し、セッションを終了した(ログインし直してもらう) */
  onCompleted?: () => void
  /** リンクが無効なとき、再送(メール入力画面)へ進む */
  onRequestNewLink?: () => void
  onGoLogin?: () => void
  /** 変更をやめる(リカバリーセッションはサインアウトされる) */
  onCancel?: () => void
  /** 通常のログイン中か(リンク以外で開いたときの戻り先の文言に使う) */
  loggedIn?: boolean
}

/**
 * checking: リカバリーリンク経由。セッションを確認中
 * ready: 変更フォームを出してよい
 * invalid: リンクの期限切れ・使用済み
 * direct: リカバリーリンクを経由せず開いた(変更フォームは出さない)
 */
type LinkStatus = 'checking' | 'ready' | 'invalid' | 'direct'

export function ResetPasswordPage({
  onCompleted,
  onRequestNewLink,
  onGoLogin,
  onCancel,
  loggedIn = false,
}: ResetPasswordPageProps) {
  const [linkStatus, setLinkStatus] = useState<LinkStatus>(
    hasRecoveryLinkError()
      ? 'invalid'
      : hasRecoveryEventSeen()
        ? 'ready'
        : hasRecoveryEvidence()
          ? 'checking'
          : 'direct',
  )
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    if (hasRecoveryLinkError()) return
    let cancelled = false

    // 変更フォームを出してよいのは、Supabase が本物のリカバリーと認めたときだけ。
    //  - PASSWORD_RECOVERY の受信(URL のトークン検証・セッション保存の後に発行される)
    //  - セッションのアクセストークンの amr に method=recovery がある(再読込後・取り逃がし対策)
    // URL ハッシュの type=recovery は手で書けるので「確認中」にするだけで、証拠にしない。
    // 通常のログイン中のセッションだけでも出さない(旧パスワードなしで変更できてしまう)。
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY' && !cancelled) setLinkStatus('ready')
    })

    if (!hasRecoveryEvidence()) {
      return () => {
        cancelled = true
        subscription.unsubscribe()
      }
    }

    getSession()
      .then((session) => {
        if (cancelled) return
        setLinkStatus((prev) =>
          prev === 'ready' || isRecoverySession(session) ? 'ready' : 'invalid',
        )
      })
      .catch(() => {
        if (!cancelled) setLinkStatus('invalid')
      })

    return () => {
      cancelled = true
      subscription.unsubscribe()
    }
  }, [])

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (isSubmitting) return
    setFormError(null)

    const nextPasswordError = !password
      ? 'このフィールドに入力してください'
      : password.length < 6
        ? 'パスワードは6文字以上にしてください'
        : null
    const nextConfirmError = !confirm
      ? 'このフィールドに入力してください'
      : password !== confirm
        ? 'パスワードが一致しません'
        : null
    setPasswordError(nextPasswordError)
    setConfirmError(nextConfirmError)
    if (nextPasswordError || nextConfirmError) return

    setIsSubmitting(true)
    try {
      await updatePassword(password)
    } catch (error) {
      setFormError(toAuthErrorMessage(error, 'パスワードの更新に失敗しました'))
      setIsSubmitting(false)
      return
    }
    try {
      // リカバリーの印(amr)は更新後もセッションに残るので、セッションを終わらせる。
      // パスワード変更なので他の端末も含めてログアウトさせる。
      try {
        await logout('global')
      } catch (error) {
        console.error('signOut(global) failed', error)
        // global が失敗したら local を試す。ただし supabase-js の local もサーバーの /logout を呼ぶため、
        // 通信できないときはセッションが残りうる(リカバリーの印は 60 分で無効になるので許容する)
        await logout('local')
      }
    } catch (error) {
      console.error('signOut(local) failed', error)
    }
    setIsSubmitting(false)
    onCompleted?.()
  }

  const handleCancel = async () => {
    try {
      await logout()
    } catch (error) {
      // サインアウトに失敗しても画面は抜ける(リカバリーセッションはいずれ期限切れになる)
      console.error('signOut failed', error)
    }
    onCancel?.()
  }

  if (linkStatus === 'checking') {
    return (
      <div className="auth-page">
        <main className="auth-page__main">
          <p className="auth-page__message" role="status">
            確認しています…
          </p>
        </main>
      </div>
    )
  }

  if (linkStatus === 'direct') {
    return (
      <div className="auth-page">
        <main className="auth-page__main">
          <div className="auth-page__form">
            <h1 className="auth-page__title">
              パスワードの
              <br />
              再設定
            </h1>
            <p className="auth-page__message" role="alert">
              パスワードの再設定は、メールに届いた再設定リンクから開いてください。
            </p>
            <button
              type="button"
              className="auth-page__submit"
              onClick={onGoLogin}
            >
              {loggedIn ? 'ホームに戻る' : 'ログインに戻る'}
            </button>
          </div>
        </main>
      </div>
    )
  }

  if (linkStatus === 'invalid' && hasGenericLinkError()) {
    // 登録確認メールのリンク期限切れなども、ここに着地する。再設定のリンクとは限らない。
    return (
      <div className="auth-page">
        <main className="auth-page__main">
          <div className="auth-page__form">
            <h1 className="auth-page__title">
              リンクが
              <br />
              使えません
            </h1>
            <p className="auth-page__message" role="alert">
              リンクの有効期限が切れているか、すでに使用された可能性があります。登録確認のメールだった場合は、ログイン画面から確認メールを再送できます。パスワードの再設定なら、もう一度メールを送信してください。
            </p>
            <button
              type="button"
              className="auth-page__submit"
              onClick={onGoLogin}
            >
              ログインへ
            </button>
            <button
              type="button"
              className="auth-page__link"
              onClick={onRequestNewLink}
            >
              パスワードの再設定メールを送る
            </button>
          </div>
        </main>
      </div>
    )
  }

  if (linkStatus === 'invalid') {
    return (
      <div className="auth-page">
        <main className="auth-page__main">
          <div className="auth-page__form">
            <h1 className="auth-page__title">
              リンクが
              <br />
              使えません
            </h1>
            <p className="auth-page__message" role="alert">
              リンクの有効期限が切れているか、すでに使用された可能性があります。もう一度メールを送信してください。
            </p>
            <button
              type="button"
              className="auth-page__submit"
              onClick={onRequestNewLink}
            >
              メールを再送する
            </button>
            <button
              type="button"
              className="auth-page__link"
              onClick={onGoLogin}
            >
              ログインに戻る
            </button>
          </div>
        </main>
      </div>
    )
  }

  return (
    <div className="auth-page">
      <main className="auth-page__main">
        <form className="auth-page__form" onSubmit={handleSubmit} noValidate>
          <h1 className="auth-page__title">
            新しいパスワードを
            <br />
            設定
          </h1>

          <div className="auth-page__fields">
            <div className="auth-page__field">
              <label className="auth-page__sr-only" htmlFor="reset-password">
                新しいパスワード
              </label>
              <input
                id="reset-password"
                className="auth-page__input"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value)
                  setPasswordError(null)
                  setFormError(null)
                }}
                placeholder="新しいパスワード(6文字以上)"
                aria-invalid={passwordError != null}
              />
              {passwordError ? (
                <p className="auth-page__field-error" role="alert">
                  {passwordError}
                </p>
              ) : null}
            </div>

            <div className="auth-page__field">
              <label className="auth-page__sr-only" htmlFor="reset-confirm">
                新しいパスワード(確認)
              </label>
              <input
                id="reset-confirm"
                className="auth-page__input"
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => {
                  setConfirm(e.target.value)
                  setConfirmError(null)
                  setFormError(null)
                }}
                placeholder="新しいパスワード(確認)"
                aria-invalid={confirmError != null}
              />
              {confirmError ? (
                <p className="auth-page__field-error" role="alert">
                  {confirmError}
                </p>
              ) : null}
              {formError ? (
                <p className="auth-page__field-error" role="alert">
                  {formError}
                </p>
              ) : null}
            </div>
          </div>

          <button
            type="submit"
            className="auth-page__submit"
            disabled={isSubmitting}
          >
            {isSubmitting ? '更新中…' : 'パスワードを更新 →'}
          </button>

          <button
            type="button"
            className="auth-page__link"
            onClick={handleCancel}
            disabled={isSubmitting}
          >
            キャンセル
          </button>
        </form>
      </main>
    </div>
  )
}
