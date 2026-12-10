import fs from "node:fs"
import path from "node:path"

export interface AutolangRequestBody {
  unavailable_libraries?: string[]
  tools_library?: string
  tools_source?: string
}

export interface AdaaiChatRequest {
  model: string
  messages: Array<{ role: string; content: string }>
  autolang?: AutolangRequestBody
}

export interface AdaaiAttempt {
  code: string
  compile_error?: string
  tokens?: number
  duration_ms?: number
}

export interface AutolangResponseBody {
  status: "ok" | "refused" | "compile_error"
  code?: string
  thought?: string
  error_code?: string
  message?: string
  compile_error?: string
  attempts?: AdaaiAttempt[]
  source_sha256?: string
  model_sha256?: string
  tools_sha256?: string
  ignored_params?: string[]
}

export interface AdaaiChatCompletion {
  id: string
  object: string
  created: number
  model: string
  choices: Array<{
    message: {
      role: string
      content: string
    }
    finish_reason: string
  }>
  usage?: {
    prompt_tokens: number
    completion_tokens: number
    total_tokens: number
  }
  autolang: AutolangResponseBody
}

export interface AdaaiErrorResponse {
  error: {
    message: string
    type?: string
    code?: string | number
  }
}

export interface AdaaiClientSuccess {
  kind: "success"
  http_status: number
  raw_json: unknown
  completion: AdaaiChatCompletion
}

export interface AdaaiClientError {
  kind: "adaai_error"
  http_status: number
  raw_json: unknown
  error_message: string
}

export interface AdaaiClientUnreachable {
  kind: "unreachable"
  error_message: string
}

export type AdaaiClientResult = AdaaiClientSuccess | AdaaiClientError | AdaaiClientUnreachable

interface AppConfig {
  adaai_base_url?: string
  http_timeout_ms?: number
}

let cachedAppConfig: AppConfig | null = null

export function getAppConfig(): AppConfig {
  if (cachedAppConfig) {
    return cachedAppConfig
  }
  try {
    const p = path.join(process.cwd(), "config.json")
    if (fs.existsSync(p)) {
      const raw = fs.readFileSync(p, "utf-8")
      cachedAppConfig = JSON.parse(raw) as AppConfig
      return cachedAppConfig
    }
  } catch {
    // Không ném lỗi nếu không đọc được tệp cấu hình
  }
  cachedAppConfig = {
    adaai_base_url: "http://127.0.0.1:8800/v1",
    http_timeout_ms: 300000,
  }
  return cachedAppConfig
}

export async function checkAdaaiHealth(customBaseUrl?: string): Promise<{
  adaai: "up" | "down"
  source_sha256?: string
  model_sha256?: string
}> {
  const config = getAppConfig()
  const rawBase = customBaseUrl ?? config.adaai_base_url ?? "http://127.0.0.1:8800/v1"
  const origin = rawBase.replace(/\/v1\/?$/, "")

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 2000)

  try {
    const res = await fetch(`${origin}/health`, {
      method: "GET",
      signal: controller.signal,
    })
    if (!res.ok) {
      return { adaai: "down" }
    }
    const data: unknown = await res.json()
    if (typeof data === "object" && data !== null) {
      const rec = data as Record<string, unknown>
      return {
        adaai: "up",
        source_sha256: typeof rec.source_sha256 === "string" ? rec.source_sha256 : undefined,
        model_sha256: typeof rec.model_sha256 === "string" ? rec.model_sha256 : undefined,
      }
    }
    return { adaai: "up" }
  } catch {
    return { adaai: "down" }
  } finally {
    clearTimeout(timer)
  }
}

export async function requestAdaaiChat(
  reqBody: AdaaiChatRequest,
  customBaseUrl?: string,
  customTimeoutMs?: number
): Promise<AdaaiClientResult> {
  const config = getAppConfig()
  const baseUrl = (customBaseUrl ?? config.adaai_base_url ?? "http://127.0.0.1:8800/v1").replace(/\/+$/, "")
  const timeoutMs = customTimeoutMs ?? config.http_timeout_ms ?? 300000

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  const endpoint = baseUrl.endsWith("/chat/completions")
    ? baseUrl
    : `${baseUrl}/chat/completions`

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(reqBody),
      signal: controller.signal,
    })

    const httpStatus = response.status
    let rawJson: unknown = null
    try {
      rawJson = await response.json()
    } catch {
      rawJson = null
    }

    if (httpStatus >= 200 && httpStatus < 300) {
      return {
        kind: "success",
        http_status: httpStatus,
        raw_json: rawJson,
        completion: rawJson as AdaaiChatCompletion,
      }
    }

    const errObj = rawJson as AdaaiErrorResponse | null
    const errorMsg =
      errObj?.error?.message || `Yêu cầu thất bại với mã trạng thái ${httpStatus}`

    return {
      kind: "adaai_error",
      http_status: httpStatus,
      raw_json: rawJson,
      error_message: errorMsg,
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return {
      kind: "unreachable",
      error_message: msg,
    }
  } finally {
    clearTimeout(timer)
  }
}
