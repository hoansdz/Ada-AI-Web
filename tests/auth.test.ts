import { describe, test, expect } from 'vitest'
import { GET as getMe } from '../src/app/api/auth/me/route'
import { POST as postLogout } from '../src/app/api/auth/logout/route'
import { NextRequest } from 'next/server'

describe('Authentication State & Session Management Tests', () => {
  test('GET /api/auth/me trả về HTTP 401 khi không có phiên đăng nhập', async () => {
    const request = new NextRequest('http://localhost:3000/api/auth/me')
    const response = await getMe(request)

    expect(response.status, 'Chưa đăng nhập phải trả về mã 401').toBe(401)
    const body: unknown = await response.json()
    expect(typeof body === 'object' && body !== null).toBe(true)
    const record = body as Record<string, unknown>
    expect(record.authenticated).toBe(false)
    expect(record.user).toBeNull()
  })

  test('POST /api/auth/logout xóa thẻ phiên trên trình duyệt', async () => {
    const sessionToken = 'ada_user_session_token_example_12345'
    const request = new NextRequest('http://localhost:3000/api/auth/logout', {
      method: 'POST',
      headers: {
        cookie: `ada_session=${sessionToken}`,
      },
    })
    const response = await postLogout(request)

    expect(response.status).toBe(200)
    const setCookie = response.headers.get('set-cookie') ?? ''
    expect(setCookie.includes('ada_session='), 'Phải thiết lập cookie ada_session').toBe(true)
    expect(setCookie.includes('Max-Age=0'), 'Cookie ada_session phải hết hạn ngay').toBe(true)
  })
})
