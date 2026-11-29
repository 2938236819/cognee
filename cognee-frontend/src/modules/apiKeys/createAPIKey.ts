/**
 * 本地实现：调本地后端 POST /v1/auth/api-keys 创建 key。
 * 上游开源版这里是桩（直接返回 "requires Cognee Cloud"），已替换为真实调用。
 */
import { CogneeInstance } from "@/modules/instances/types";

export interface CreatedApiKey {
  id: string;
  key: string;
}

export type CreateApiKeyResult =
  | { ok: true; key: CreatedApiKey | null }
  | { ok: false; error: string; status?: number };

export default async function createApiKey(
  options: { name?: string; noRedirectOnAuth?: boolean } = {},
  instance?: CogneeInstance | null,
): Promise<CreateApiKeyResult> {
  if (!instance) {
    return { ok: false, error: "Not connected to a Cognee backend." };
  }

  try {
    const res = await instance.fetch("/v1/auth/api-keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: options.name?.trim() || "default" }),
    });

    if (!res.ok) {
      let message = `Request failed (${res.status})`;
      try {
        const body = await res.json();
        message = body?.detail || body?.error || message;
      } catch {
        /* 响应体不是 JSON，用状态码兜底 */
      }
      return { ok: false, error: message, status: res.status };
    }

    const data = await res.json();
    if (!data?.id || !data?.key) {
      return { ok: true, key: null };
    }
    return { ok: true, key: { id: data.id, key: data.key } };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error while creating the key.",
    };
  }
}
