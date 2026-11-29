/**
 * 本地实现：直接调本地后端的 API Key 接口。
 * 上游开源版这里是桩（无条件 return []），已替换为真实调用。
 */
import { CogneeInstance } from "@/modules/instances/types";

export interface ApiKey {
  id: string;
  key: string;
  label: string;
  name: string;
}

export default async function getApiKeys(
  instance?: CogneeInstance | null,
): Promise<ApiKey[]> {
  if (!instance) return [];
  try {
    const res = await instance.fetch("/v1/auth/api-keys");
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? (data as ApiKey[]) : [];
  } catch {
    return [];
  }
}
