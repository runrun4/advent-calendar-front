import { useEffect, useState } from 'react'
import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import type { User } from '../types/user'
import {
  getCurrentUser,
  getSession,
  mapUser,
} from '../services/authService'
import { markRecoveryEvent } from '../services/recoveryLink'
import { supabase } from '../services/supabase'

export type AuthPhase = 'splash' | 'auth' | 'setup' | 'app'

export function useAuth() {
  const [user, setUser] = useState<User | null>(null)
  const [phase, setPhase] = useState<AuthPhase>('splash')
  const [isLoading, setIsLoading] = useState(true)
  const [isBootstrapped, setIsBootstrapped] = useState(false)

  useEffect(() => {
    let cancelled = false

    const bootstrap = async () => {
      try {
        const session = await getSession()
        if (cancelled) return

        if (session?.user) {
          const current = await getCurrentUser()
          if (cancelled) return
          setUser(current)
        } else {
          setUser(null)
        }

        // ログイン有無に関わらず、起動時は必ずスプラッシュから
        setPhase('splash')
      } catch {
        if (!cancelled) {
          setUser(null)
          setPhase('splash')
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false)
          setIsBootstrapped(true)
        }
      }
    }

    void bootstrap()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(
      (event: AuthChangeEvent, session: Session | null) => {
        // どの URL に着地しても、リカバリーリンクなら再設定画面へ誘導する
        if (event === 'PASSWORD_RECOVERY') markRecoveryEvent()
        if (!session?.user) {
          setUser(null)
          return
        }
        setUser(mapUser(session.user))
      },
    )

    return () => {
      cancelled = true
      subscription.unsubscribe()
    }
  }, [])

  return {
    user,
    setUser,
    phase,
    setPhase,
    isLoading,
    setIsLoading,
    isBootstrapped,
  }
}
