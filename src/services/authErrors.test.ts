import { describe, expect, it } from 'vitest'
import {
  isEmailNotConfirmed,
  isEmailSendRateLimit,
  toAuthErrorMessage,
} from './authErrors'

describe('toAuthErrorMessage', () => {
  it('code なしの "should be different from the old password" は同一パスワードの文言になる', () => {
    expect(
      toAuthErrorMessage(
        { message: 'New password should be different from the old password.' },
        'fallback',
      ),
    ).toContain('現在と同じパスワード')
  })

  it('code なしの弱いパスワードは推測されやすいの文言になる', () => {
    expect(
      toAuthErrorMessage({ message: 'Password should be at least 6 characters.' }, 'fallback'),
    ).toContain('推測されやすい')
    expect(
      toAuthErrorMessage({ message: 'Password is known to be weak' }, 'fallback'),
    ).toContain('推測されやすい')
  })

  it('code があれば code を優先する', () => {
    expect(
      toAuthErrorMessage({ code: 'same_password', message: 'whatever' }, 'fallback'),
    ).toContain('現在と同じパスワード')
  })

  it('未知のエラーは fallback', () => {
    expect(toAuthErrorMessage({ message: 'boom' }, 'fallback')).toBe('fallback')
    expect(toAuthErrorMessage(null, 'fallback')).toBe('fallback')
  })
})

describe('isEmailSendRateLimit / isEmailNotConfirmed', () => {
  it('code と message の両方で判定する', () => {
    expect(isEmailSendRateLimit({ code: 'over_email_send_rate_limit' })).toBe(true)
    expect(isEmailSendRateLimit({ message: 'Email rate limit exceeded' })).toBe(true)
    expect(isEmailSendRateLimit({ code: 'over_request_rate_limit' })).toBe(false)
    expect(isEmailSendRateLimit(null)).toBe(false)

    expect(isEmailNotConfirmed({ code: 'email_not_confirmed' })).toBe(true)
    expect(isEmailNotConfirmed({ message: 'Email not confirmed' })).toBe(true)
    expect(isEmailNotConfirmed({ code: 'invalid_credentials' })).toBe(false)
  })
})
