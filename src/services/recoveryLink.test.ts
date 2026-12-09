import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  captureRecoveryLinkFromUrl,
  hasRecoveryEvidence,
  hasRecoveryLinkError,
  isRecoveryRoute,
  leaveRecoveryRoute,
  markRecoveryEvent,
  subscribeRecovery,
} from './recoveryLink'

function open(url: string) {
  window.history.replaceState(null, '', url)
  captureRecoveryLinkFromUrl()
}

describe('recoveryLink', () => {
  afterEach(() => {
    leaveRecoveryRoute()
    captureRecoveryLinkFromUrl()
  })

  it('通常のパスでは再設定画面にしない', () => {
    open('/')
    expect(isRecoveryRoute()).toBe(false)
    expect(hasRecoveryEvidence()).toBe(false)
  })

  it('/auth/reset-password を直接開いても、証拠がなければ evidence は false', () => {
    open('/auth/reset-password')
    expect(isRecoveryRoute()).toBe(true)
    expect(hasRecoveryEvidence()).toBe(false)
  })

  it('/ に type=recovery で着地しても再設定画面にする', () => {
    open('/#access_token=x&refresh_token=y&type=recovery')
    expect(isRecoveryRoute()).toBe(true)
    expect(hasRecoveryEvidence()).toBe(true)
  })

  it('ハッシュを消されたあとの再読込でも証拠が残る', () => {
    open('/#access_token=x&type=recovery')
    open('/') // supabase-js がハッシュを消費したあとの再読込
    expect(hasRecoveryEvidence()).toBe(true)
    expect(isRecoveryRoute()).toBe(true)
  })

  it('/ に error_code 付きで着地してもリンクエラーとして扱う', () => {
    open('/#error=access_denied&error_code=otp_expired')
    expect(hasRecoveryLinkError()).toBe(true)
    expect(isRecoveryRoute()).toBe(true)
  })

  it('再設定パスではクエリの error / error_code もリンクエラー', () => {
    open('/auth/reset-password?error=access_denied')
    expect(hasRecoveryLinkError()).toBe(true)
    open('/auth/reset-password?error_code=otp_expired')
    expect(hasRecoveryLinkError()).toBe(true)
  })

  it('他のパスのクエリの error はリンクエラーにしない', () => {
    open('/?error=something')
    expect(hasRecoveryLinkError()).toBe(false)
  })

  it('markRecoveryEvent は購読者へ通知し、証拠を立てる', () => {
    open('/')
    const listener = vi.fn()
    const unsubscribe = subscribeRecovery(listener)
    markRecoveryEvent()
    expect(listener).toHaveBeenCalledTimes(1)
    expect(hasRecoveryEvidence()).toBe(true)
    unsubscribe()
    markRecoveryEvent()
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('leaveRecoveryRoute は URL を / に戻し、再読込でも戻らない', () => {
    open('/auth/reset-password#access_token=x&type=recovery')
    leaveRecoveryRoute()
    expect(window.location.pathname).toBe('/')
    captureRecoveryLinkFromUrl()
    expect(isRecoveryRoute()).toBe(false)
  })
})
