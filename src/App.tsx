import { useState, useSyncExternalStore } from 'react'
import { useAuth } from './hooks/useAuth'
import { AppHome } from './pages/app/AppHome'
import {
  AuthFlow,
  type AuthView,
} from './pages/auth/AuthFlow'
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage'
import { SplashScreen } from './pages/auth/SplashScreen'
import {
  isRecoveryRoute,
  leaveRecoveryRoute,
  subscribeRecovery,
} from './services/recoveryLink'

const PASSWORD_RESET_NOTICE = '新しいパスワードでログインしてください'

function App() {
  const {
    user,
    setUser,
    phase,
    setPhase,
    isBootstrapped,
  } = useAuth()

  const [authView, setAuthView] =
    useState<AuthView>('login')

  // ログイン画面の上部に出す案内(パスワード再設定の完了後など)
  const [loginNotice, setLoginNotice] = useState<string | null>(null)

  const [showSplash, setShowSplash] =
    useState(true)

  // パスワード再設定メールのリンクから開かれた場合
  // 再設定リンクがどの URL に着地しても(PASSWORD_RECOVERY を受けたら)再設定画面へ
  const isRecovering = useSyncExternalStore(subscribeRecovery, isRecoveryRoute)

  if (!isBootstrapped) {
    return null
  }

  // ================================
  // パスワード再設定(/auth/reset-password)
  // スプラッシュを挟まず、そのまま新パスワード入力へ
  // ================================
  if (isRecovering) {
    const leave = () => {
      leaveRecoveryRoute()
      setShowSplash(false)
    }
    return (
      <ResetPasswordPage
        loggedIn={user != null}
        onCompleted={() => {
          // 更新後はセッションを終了済み。新しいパスワードでログインし直してもらう
          setUser(null)
          setAuthView('login')
          setPhase('auth')
          setLoginNotice(PASSWORD_RESET_NOTICE)
          leave()
        }}
        onRequestNewLink={() => {
          setAuthView('forgot')
          setPhase('auth')
          leave()
        }}
        onCancel={() => {
          // リカバリーセッションのままログイン状態にしない
          setUser(null)
          setAuthView('login')
          setPhase('auth')
          leave()
        }}
        onGoLogin={() => {
          setAuthView('login')
          setPhase(user ? 'app' : 'auth')
          leave()
        }}
      />
    )
  }

  // ================================
  // SplashScreen
  // ================================
  if (showSplash) {
    const finishSplash = () => {
      setShowSplash(false)

      // PWAは2秒後 / Webはボタン。
      // どちらもログイン済みならアプリへ
      setPhase(
        user ? 'app' : 'auth',
      )
    }

    return (
      <SplashScreen
        onLoadingComplete={finishSplash}
        onWebContinue={finishSplash}
      />
    )
  }

  // ================================
  // 認証画面
  // ================================
  if (phase !== 'app') {
    return (
      <AuthFlow
        phase={phase}
        authView={authView}
        user={user}
        setPhase={setPhase}
        setAuthView={(view) => {
          // ログイン画面を離れたら再設定完了の案内は消す(戻ったときに再表示しない)
          if (view !== 'login') setLoginNotice(null)
          setAuthView(view)
        }}
        setUser={setUser}
        loginNotice={loginNotice}
      />
    )
  }

  // ================================
  // アプリ本体
  // ================================
  return (
    <AppHome
      user={user}
      onUserUpdated={setUser}
      onLoggedOut={() => {
        setLoginNotice(null)
        setUser(null)
        setAuthView('login')
        setPhase('auth')
      }}
    />
  )
}

export default App
