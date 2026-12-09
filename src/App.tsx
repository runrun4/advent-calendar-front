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
        onCompleted={(nextUser) => {
          setUser(nextUser)
          setAuthView('login')
          setPhase(nextUser.isSetupComplete ? 'app' : 'setup')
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
        setAuthView={setAuthView}
        setUser={setUser}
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
        setUser(null)
        setAuthView('login')
        setPhase('auth')
      }}
    />
  )
}

export default App
