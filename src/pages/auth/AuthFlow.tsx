import type { AuthPhase } from '../../hooks/useAuth'
import type { User } from '../../types/user'
import { AuthPage } from './AuthPage'
import { ForgotPasswordPage } from './ForgotPasswordPage'
import { InitialSetup } from './InitialSetup'
import { RegisterPage } from './RegisterPage'
import { SplashScreen } from './SplashScreen'

export type AuthView = 'login' | 'register' | 'forgot'

type AuthFlowProps = {
  phase: AuthPhase
  authView: AuthView
  user: User | null
  setPhase: (phase: AuthPhase) => void
  setAuthView: (view: AuthView) => void
  setUser: (user: User | null) => void
  loginNotice?: string | null
}

export function AuthFlow({
  phase,
  authView,
  user,
  setPhase,
  setAuthView,
  setUser,
  loginNotice,
}: AuthFlowProps) {
  if (phase === 'splash') {
    return (
      <SplashScreen
        onLoadingComplete={() => {
          // ログイン済み → イベント画面 / 未ログイン → 認証画面
          setPhase(user ? 'app' : 'auth')
        }}
        onWebContinue={() => {
          setPhase(user ? 'app' : 'auth')
        }}
      />
    )
  }

  if (phase === 'auth' && authView === 'login') {
    return (
      <AuthPage
        notice={loginNotice}
        onAuthenticated={(nextUser) => {
          setUser(nextUser)
          setPhase('app')
        }}
        onGoRegister={() => setAuthView('register')}
        onGoForgotPassword={() => setAuthView('forgot')}
      />
    )
  }

  if (phase === 'auth' && authView === 'register') {
    return (
      <RegisterPage
        onRegistered={(nextUser) => {
          setUser(nextUser)
          setPhase('setup')
        }}
        onGoLogin={() => setAuthView('login')}
      />
    )
  }

  if (phase === 'auth' && authView === 'forgot') {
    return <ForgotPasswordPage onGoLogin={() => setAuthView('login')} />
  }

  if (phase === 'setup') {
    return (
      <InitialSetup
        onComplete={(nextUser) => {
          setUser(nextUser)
          setPhase('app')
        }}
      />
    )
  }

  return null
}
