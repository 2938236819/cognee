/**
 * 本地实现：调本地后端 DELETE /v1/auth/api-keys/{id} 吊销 key。
 * 上游开源版这里是桩（只打一条 console.warn），已替换为真实调用。
 */
import { CogneeInstance } from "@/modules/instances/types";

export default async function deleteApiKey(
  keyId: string,
  instance?: CogneeInstance | null,
): Promise<void> {
  if (!instance) {
    throw new Error("Not connected to a Cognee backend.");
  }
  const res = await instance.fetch(`/v1/auth/api-keys/${encodeURIComponent(keyId)}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      message = body?.detail || body?.error || message;
    } catch {
      /* 忽略非 JSON 响应体 */
    }
    throw new Error(message);
  }
}
