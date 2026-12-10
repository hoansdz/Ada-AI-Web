import crypto from 'node:crypto'
import http from 'node:http'
import type { AddressInfo } from 'node:net'

// Máy chủ AdaAI giả chạy cục bộ trong test: chỉ dùng để kiểm cơ chế hàng đợi và thực thi của app.
// Mã trả về là mã thật mô hình AdaAI đã sinh cho đề "đếm đơn đang giao" (không phải kết quả chấm mô hình).
export const FAKE_SHIPPING_COUNT_CODE = [
  'val trackingStatus = "shipping"',
  'val inProgressOrders = Shop.listOrders(trackingStatus)',
  'var inProgressCount = 0',
  'for (o in inProgressOrders) {',
  '    if (o.status == trackingStatus) {',
  '        inProgressCount += 1',
  '    }',
  '}',
  'println(inProgressCount)',
].join('\n')

export interface FakeAdaaiServer {
  baseUrl: string
  close: () => Promise<void>
}

interface FakeRequestBody {
  autolang?: { tools_source?: string }
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

export async function startFakeAdaaiServer(code: string): Promise<FakeAdaaiServer> {
  const server = http.createServer((req, res) => {
    void (async (): Promise<void> => {
      if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
        res.writeHead(404, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: { message: 'not found' } }))
        return
      }
      const body = JSON.parse(await readBody(req)) as FakeRequestBody
      const toolsSource = body.autolang?.tools_source
      const toolsSha256 =
        toolsSource === undefined
          ? undefined
          : crypto.createHash('sha256').update(toolsSource, 'utf8').digest('hex')
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify({
          id: 'chatcmpl_fake',
          object: 'chat.completion',
          created: Math.floor(Date.now() / 1000),
          model: 'adaai-autolang',
          choices: [{ message: { role: 'assistant', content: code }, finish_reason: 'stop' }],
          autolang: { status: 'ok', code, tools_sha256: toolsSha256 },
        }),
      )
    })()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return {
    baseUrl: `http://127.0.0.1:${port}/v1`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  }
}
