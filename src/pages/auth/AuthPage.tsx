import { useState, type FormEvent } from 'react'
import { useCooldown } from '../../hooks/useCooldown'
import {
  loginWithEmailPassword,
  resendSignupConfirmation,
} from '../../services/authService'
import {
  isEmailNotConfirmed,
  isEmailSendRateLimit,
  toAuthErrorMessage,
} from '../../services/authErrors'
import { getMe, mergeMeIntoUser } from '../../services/userApi'
import type { User } from '../../types/user'
import './AuthPage.css'

type AuthPageProps = {
  onAuthenticated?: (user: User) => void
  onGoRegister?: () => void
  onGoForgotPassword?: () => void
  /** ログイン画面の上部に出す案内(パスワード再設定の完了後など) */
  notice?: string | null
}

/** 確認メールを再送できるようになるまでの秒数 */
const RESEND_COOLDOWN_SECONDS = 60

const RESEND_NOTICE =
  '確認メールを再送しました。届かないときは迷惑メールフォルダもご確認ください。'

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

export function AuthPage({
  onAuthenticated,
  onGoRegister,
  onGoForgotPassword,
  notice,
}: AuthPageProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [emailError, setEmailError] = useState<string | null>(null)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  // メール未確認でログインできなかったとき、確認メールの再送を案内する
  const [needsConfirmation, setNeedsConfirmation] = useState(false)
  const [resendNotice, setResendNotice] = useState<string | null>(null)
  const [isResending, setIsResending] = useState(false)
  const { remaining: cooldown, start: startCooldown } = useCooldown()

  const handleResend = async () => {
    if (isResending || cooldown > 0) return
    setFormError(null)
    setIsResending(true)
    try {
      await resendSignupConfirmation(email)
      setResendNotice(RESEND_NOTICE)
      startCooldown(RESEND_COOLDOWN_SECONDS)
    } catch (error) {
      // 頻度制限は成功と同じ表示にする(アカウントの有無を漏らさない)
      if (isEmailSendRateLimit(error)) {
        setResendNotice(RESEND_NOTICE)
        startCooldown(RESEND_COOLDOWN_SECONDS)
      } else {
        setFormError(toAuthErrorMessage(error, '再送に失敗しました'))
      }
    } finally {
      setIsResending(false)
    }
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setFormError(null)
    setNeedsConfirmation(false)
    setResendNotice(null)

    const nextEmailError = !email.trim()
      ? 'このフィールドに入力してください'
      : !isValidEmail(email.trim())
        ? '有効なメールアドレスを入力してください'
        : null
    const nextPasswordError = !password
      ? 'このフィールドに入力してください'
      : null

    setEmailError(nextEmailError)
    setPasswordError(nextPasswordError)

    if (nextEmailError || nextPasswordError) return

    setIsSubmitting(true)

    try {
      const authUser = await loginWithEmailPassword(email, password)
      let nextUser = authUser
      try {
        const me = await getMe()
        nextUser = mergeMeIntoUser(authUser, me)
      } catch (error) {
        // ログイン自体は成功しているので、プロフィール取得失敗でも進める
        console.error('GET /v1/me failed', error)
      }
      onAuthenticated?.(nextUser)
    } catch (error) {
      setNeedsConfirmation(isEmailNotConfirmed(error))
      setFormError(toAuthErrorMessage(error, 'ログインに失敗しました'))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="auth-page">
      <main className="auth-page__main">
        <form className="auth-page__form" onSubmit={handleSubmit} noValidate>
          <h1 className="auth-page__title">
            るんるんする準備は
            <br />
            できていますか？
          </h1>

          {notice ? (
            <p className="auth-page__message" role="status">
              {notice}
            </p>
          ) : null}

          <div className="auth-page__fields">
            <div className="auth-page__field">
              <label className="auth-page__sr-only" htmlFor="login-email">
                メールアドレス
              </label>
              <input
                id="login-email"
                className="auth-page__input"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value)
                  setEmailError(null)
                  setFormError(null)
                }}
                placeholder="メールアドレス"
                aria-invalid={emailError != null}
              />
              {emailError ? (
                <p className="auth-page__field-error" role="alert">
                  {emailError}
                </p>
              ) : null}
            </div>

            <div className="auth-page__field">
              <label className="auth-page__sr-only" htmlFor="login-password">
                パスワード
              </label>
              <input
                id="login-password"
                className="auth-page__input"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value)
                  setPasswordError(null)
                  setFormError(null)
                }}
                placeholder="パスワード"
                aria-invalid={passwordError != null}
              />
              {passwordError ? (
                <p className="auth-page__field-error" role="alert">
                  {passwordError}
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
            {isSubmitting ? 'ログイン中…' : 'ログイン →'}
          </button>

          {needsConfirmation ? (
            <>
              {resendNotice ? (
                <p className="auth-page__message" role="status">
                  {resendNotice}
                </p>
              ) : null}
              <button
                type="button"
                className="auth-page__link"
                onClick={handleResend}
                disabled={isResending || isSubmitting || cooldown > 0}
              >
                {isResending
                  ? '送信中…'
                  : cooldown > 0
                    ? `再送まで ${cooldown} 秒`
                    : '確認メールを再送'}
              </button>
            </>
          ) : null}

          <button
            type="button"
            className="auth-page__link auth-page__link--sub"
            onClick={onGoForgotPassword}
            disabled={isSubmitting}
          >
            パスワードを忘れた方
          </button>

          <button
            type="button"
            className="auth-page__link"
            onClick={onGoRegister}
            disabled={isSubmitting}
          >
            新規作成はこちら
          </button>
        </form>
      </main>
    </div>
  )
}
