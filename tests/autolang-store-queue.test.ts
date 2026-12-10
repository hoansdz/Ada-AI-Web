import { describe, test, expect, beforeEach, beforeAll, afterAll } from 'vitest'
import { taskStore } from '../src/lib/store'
import { taskQueue } from '../src/lib/queue'
import { FAKE_SHIPPING_COUNT_CODE, startFakeAdaaiServer, type FakeAdaaiServer } from './helpers/fake-adaai-server'

describe('AutoLang TaskStore & TaskQueue Tests', () => {
  let fakeAdaai: FakeAdaaiServer | null = null

  beforeAll(async () => {
    fakeAdaai = await startFakeAdaaiServer(FAKE_SHIPPING_COUNT_CODE)
    taskQueue.setBaseUrl(fakeAdaai.baseUrl)
  })

  afterAll(async () => {
    taskQueue.setBaseUrl(undefined)
    await fakeAdaai?.close()
  })

  const testConvId1 = `conv_test_${Date.now()}_1`
  const testConvId2 = `conv_test_${Date.now()}_2`

  beforeEach(() => {
    // Dọn dẹp các hội thoại thử nghiệm trước khi chạy
    taskStore.deleteConversation(testConvId1)
    taskStore.deleteConversation(testConvId2)
  })

  test('Tạo tác vụ mới yêu cầu đầy đủ conversation_id và nội dung text', () => {
    const task = taskStore.createTask({
      conversation_id: testConvId1,
      text: 'Đếm số đơn đang giao',
      toolpack: 'shop',
      run: true,
    })

    expect(task.id.startsWith('task_')).toBe(true)
    expect(task.conversation_id).toBe(testConvId1)
    expect(task.text).toBe('Đếm số đơn đang giao')
    expect(task.toolpack).toBe('shop')
    expect(task.run).toBe(true)
    expect(task.status).toBe('queued')
  })

  test('Lọc danh sách tác vụ theo conversation_id riêng biệt', () => {
    taskStore.createTask({
      conversation_id: testConvId1,
      text: 'Tác vụ 1 của hội thoại 1',
    })
    taskStore.createTask({
      conversation_id: testConvId1,
      text: 'Tác vụ 2 của hội thoại 1',
    })
    taskStore.createTask({
      conversation_id: testConvId2,
      text: 'Tác vụ duy nhất của hội thoại 2',
    })

    const tasksConv1 = taskStore.listTasks(testConvId1)
    const tasksConv2 = taskStore.listTasks(testConvId2)

    expect(tasksConv1.length, 'Hội thoại 1 phải có đúng 2 tác vụ').toBe(2)
    expect(tasksConv2.length, 'Hội thoại 2 phải có đúng 1 tác vụ').toBe(1)
    expect(tasksConv1[0].text).toBe('Tác vụ 1 của hội thoại 1')
    expect(tasksConv1[1].text).toBe('Tác vụ 2 của hội thoại 1')
    expect(tasksConv2[0].text).toBe('Tác vụ duy nhất của hội thoại 2')
  })

  test('Gom nhóm danh sách hội thoại có tiêu đề và số lượng tác vụ chính xác', () => {
    taskStore.createTask({
      conversation_id: testConvId1,
      text: 'Kiểm tra tồn kho các mặt hàng quạt điện',
    })
    taskStore.createTask({
      conversation_id: testConvId1,
      text: 'Gửi tin nhắn thông báo cho khách',
    })

    const conversations = taskStore.listConversations()
    const target = conversations.find((c) => c.id === testConvId1)

    expect(target !== undefined, 'Hội thoại phải xuất hiện trong danh sách tổng').toBe(true)
    if (target === undefined) {
      throw new Error('Hội thoại phải xuất hiện trong danh sách tổng')
    }
    expect(target.id).toBe(testConvId1)
    expect(target.title).toBe('Kiểm tra tồn kho các mặt hàng quạt điện')
    expect(target.task_count).toBe(2)
  })

  test('Hàng đợi TaskQueue xử lý tác vụ tuần tự tới trạng thái hoàn thành', async () => {
    const task = taskStore.createTask({
      conversation_id: testConvId1,
      text: 'Đếm số lượng đơn hàng đang có trạng thái vận chuyển shipping',
      toolpack: 'shop',
      run: true,
    })

    expect(task.status).toBe('queued')

    taskQueue.trigger()
    await taskQueue.waitForIdle(20000)

    const updated = taskStore.getTask(task.id)
    expect(updated).not.toBeNull()
    if (updated === null) {
      throw new Error('Tác vụ phải tồn tại trong store')
    }
    expect(updated.status, 'Tác vụ phải hoàn tất thành công').toBe('done')
    expect(updated.code !== undefined && updated.code.length > 0, 'Phải có mã AutoLang đã sinh').toBe(true)
    expect(updated.run_result).toBeDefined()
    if (updated.run_result === undefined) {
      throw new Error('Phải có kết quả thực thi')
    }
    expect(updated.run_result.stdout.trim(), 'Kết quả đếm phải bằng 4').toBe('4')
  })

  test('Xóa an toàn toàn bộ tác vụ của một cuộc hội thoại', () => {
    taskStore.createTask({
      conversation_id: testConvId1,
      text: 'Tác vụ sẽ bị xóa',
    })

    const deleteRes = taskStore.deleteConversation(testConvId1)
    expect(deleteRes.ok).toBe(true)

    const remainingTasks = taskStore.listTasks(testConvId1)
    expect(remainingTasks.length, 'Không còn tác vụ nào sau khi xóa hội thoại').toBe(0)
  })
})
