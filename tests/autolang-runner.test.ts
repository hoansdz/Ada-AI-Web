import { describe, test, expect } from 'vitest'
import { runCode } from '../src/lib/runner'
import { getToolpack } from '../src/lib/toolpacks'

describe('AutoLang Runner Tests', () => {
  const shopToolpack = getToolpack('shop')

  test('Toolpack shop được nạp đầy đủ thông tin và mã băm SHA-256', () => {
    expect(shopToolpack, 'Toolpack shop phải tồn tại').not.toBeNull()
    if (shopToolpack === null) {
      throw new Error('Toolpack shop phải tồn tại')
    }
    expect(shopToolpack.name).toBe('shop')
    expect(shopToolpack.library).toBe('tools/shop')
    expect(shopToolpack.sha256.length === 64, 'Mã băm SHA-256 phải đủ 64 ký tự hex').toBe(true)
    expect(Object.keys(shopToolpack.natives).length > 0, 'Phải có các hàm native').toBe(true)
  })

  test('Runner thực thi mã gọi Shop.listOrders("shipping") và in số lượng chính xác', async () => {
    expect(shopToolpack).not.toBeNull()
    if (shopToolpack === null) {
      throw new Error('Toolpack shop phải tồn tại')
    }
    const code = `
      val orders = Shop.listOrders("shipping")
      println(orders.length())
    `

    const result = await runCode(code, shopToolpack)
    expect(result.status, 'Trạng thái chạy phải thành công').toBe('ok')
    expect(result.stdout.trim(), 'Đầu ra stdout phải bằng 4').toBe('4')
    expect(result.tool_calls.length, 'Phải ghi nhận đúng 1 lượt gọi tool').toBe(1)
    expect(result.tool_calls[0].tool).toBe('shop_list_orders')
    expect(result.tool_calls[0].effect, 'listOrders không có tác dụng phụ').toBe(false)
    expect(result.error).toBeNull()
  })

  test('Runner thực thi gọi Zalo.sendMessage và ghi nhận tác dụng phụ', async () => {
    expect(shopToolpack).not.toBeNull()
    if (shopToolpack === null) {
      throw new Error('Toolpack shop phải tồn tại')
    }
    const code = `
      Zalo.sendMessage("C001", "Don hang da gui")
      Zalo.sendMessage("C002", "Don hang dang tren duong")
    `

    const result = await runCode(code, shopToolpack)
    expect(result.status).toBe('ok')
    expect(result.tool_calls.length, 'Phải ghi nhận đúng 2 lượt gọi').toBe(2)
    expect(result.tool_calls[0].tool).toBe('zalo_send_message')
    expect(result.tool_calls[0].effect, 'zalo_send_message có tác dụng phụ').toBe(true)
    expect(result.tool_calls[1].tool).toBe('zalo_send_message')
    expect(result.tool_calls[1].effect).toBe(true)
  })

  test('Runner xử lý lỗi cú pháp và trả về trạng thái compile_error', async () => {
    const invalidCode = `
      val x = ;;;
    `

    const result = await runCode(invalidCode, null)
    expect(result.status, 'Phải bắt được lỗi biên dịch').toBe('compile_error')
    expect(result.error !== null && result.error.length > 0, 'Phải có thông điệp lỗi biên dịch').toBe(true)
  })

  test('Runner có cơ chế bảo vệ ngắt vòng lặp vô tận (timeout)', async () => {
    const infiniteLoopCode = `
      var i = 0
      while (true) {
        i = i + 1
      }
    `

    const result = await runCode(infiniteLoopCode, null)
    expect(result.status, 'Phải dừng lại do quá thời gian quy định').toBe('timeout')
  })
})
