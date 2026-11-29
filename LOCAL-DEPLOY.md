# 本地部署说明（Cognee + Ollama 本地模型版）

部署位置：`/Volumes/PSSD/docker/cognee`
自有 fork：[2938236819/cognee](https://github.com/2938236819/cognee)，本地改动在 **`local/dsh`** 分支
上游仓库：[topoteretes/cognee](https://github.com/topoteretes/cognee)（Apache-2.0，v1.6.11）

## 当前模型架构（2026-11-29 最终版：云端 LLM + 本地向量）

| 用途 | 模型 | 跑在哪 | 上下文 |
|---|---|---|---|
| tdai proxy 对话转发（DSH 主对话） | `glm-5.3-flash`（公司 key） | 智谱云 | 128K+ |
| tdai 记忆注入的 LLM | `glm-5.3-flash` | 智谱云 | 128K+ |
| Cognee 记忆抽取（cognify 的 LLM） | `glm-5.3-flash` | 智谱云 | 128K+ |
| Cognee 向量化 | `bge-m3`（1024 维） | 宿主 Ollama | — |

原因：本地 7B 上下文 32K 封顶（64K 时 swap 抖动不可用）、抽取质量差（2 节点 vs GLM 的 54 节点）。
混合方案：LLM 吃云端的上下文和质量，高频低价的 embedding 留本地。实测建图 54 节点/108 边，cognify 23 秒。

演进史：opencode.ai（余额耗尽 402）→ 本地 Ollama 7B（上下文/质量受限）→ GLM+本地混合（当前）。

## Ollama

- 数据目录：`/Volumes/PSSD/.ollama/models`（`launchctl setenv OLLAMA_MODELS` +
  `kickstart com.ollama.ollama` 生效；Ollama.app 的 GUI 设置**不**读 launchctl setenv，
  改完必须用 kickstart 重启服务，并 `ps eww` 复核进程环境变量）
- 监听：`0.0.0.0:11434`（容器经 `host.docker.internal:11434` 访问）
- **上下文窗口**：Ollama 默认只有 4096，DSH 一轮就要 ~14k tokens，必爆。已做双保险：
  1. `launchctl setenv OLLAMA_CONTEXT_LENGTH 16384`（服务级默认）
  2. Modelfile 里 `PARAMETER num_ctx 32768`（qwen2.5-coder:7b 烤进模型定义，
     已实测 29022 tokens 请求通过；这是该模型原生上限，YaRN 128K 在 16GB 内存不可行）
  导入命令：`ollama create qwen2.5-coder:7b -f Modelfile.coder`（GGUF 在 /Volumes/PSSD/gguf/）
- 模型来源：因 registry.ollama.ai 不稳定（频繁 unexpected EOF），改从 modelscope 下
  GGUF 后 `ollama create` 导入：
  - `qwen2.5-coder-7b-instruct-q4_k_m.gguf` ← Qwen/Qwen2.5-Coder-7B-Instruct-GGUF
  - `bge-m3-F16.gguf` ← Xorbits/bge-m3-GGUF
  - GGUF 备份在 `/Volumes/PSSD/gguf/`

## 访问入口

| 入口 | 地址 |
| - | - |
| Cognee 管理界面 | http://localhost:3000 |
| Cognee REST API | http://localhost:8000 |
| tdai Panel | http://localhost:8125/ |
| tdai proxy（DSH 用） | http://localhost:8096/dsh/default |

Cognee 登录：`admin@cognee.dev`，密码在 `.env` 的 `DEFAULT_USER_PASSWORD`。

⚠️ `down -v` 会清用户库 → 旧 API Key 全部失效。重建后需重新生成 key 并更新
`~/.dsh/cognee-api-key`（DSH 插件 v0.2.3 起遇 401 会自动重读该文件，无需重启）。

## Cognee 本地适配（fork 的 local/dsh 分支上）

1. `Dockerfile.local` / `cognee-frontend/Dockerfile.local`：免 ghcr + 国内镜像源
2. `docker-compose.local.yml`：只起 API + UI，DB 内嵌
3. 前端 API Key 导流桩补全（createAPIKey / getApiKeys / deleteAPIKey）
4. `env.local.example`：配置模板
5. `LOCAL-DEPLOY.md`：本文件

## ⚠️ 换 embedding 模型的铁律

LanceDB 向量维度建表时写死。换 embedding 必须：

```bash
docker compose -f docker-compose.local.yml down -v   # 清卷
docker compose -f docker-compose.local.yml up -d
# 然后重新 add + cognify
```

## 已知取舍

- **抽取质量下降**：7b coder 模型建图抽的实体少（实测 2 节点 vs 之前 deepseek 的 15 节点）。
  预算恢复后可把 `.env` 的 `LLM_*` 三行改回云端，embedding 保留本地 bge-m3。
- **tdai 不支持图片**：qwen2.5-coder 是纯文本模型，DSH 里 tdai 的模型声明已改为 `[text]`
  （`cordis.patch.yml`），带图消息请切其他 provider。
- **内存**：7B + bge-m3 同时常驻约 8GB，M4/16GB 够用但别同时跑大任务。

## 常用命令

```bash
# Cognee
cd /Volumes/PSSD/docker/cognee
docker compose -f docker-compose.local.yml ps / logs -f cognee / up -d --build / down -v

# tdai（stop-all.sh 不带 --purge 不删数据卷；千万别加 --purge）
cd /Volumes/PSSD/docker/TencentDB-Agent-Memory/deploy/global-images
./stop-all.sh && ./start-memory-core.sh && ./start-memory-hub.sh && ./start-proxy.sh

# Ollama
ollama list / ollama ps / ollama pull <model>
# 重启（保留 launchctl setenv 的环境变量）：
launchctl kickstart -k "gui/$(id -u)/com.ollama.ollama"
```

## 回滚（如需切回云端）

```bash
cd /Volumes/PSSD/docker/TencentDB-Agent-Memory/deploy/global-images
cp .env.bak-20261129-151022 .env && ./stop-all.sh && ./start-memory-core.sh && ./start-memory-hub.sh && ./start-proxy.sh

cd /Volumes/PSSD/docker/cognee
# .env.bak-1795935995 是 opencode 版（已失效）；云版需重填有效 key
```

## DSH 插件

`@wfm-cn/dsh-cognee-memory` v0.2.2（https://github.com/2938236819/dsh-plugins）：
自动召回 + 自动捕获 + 设置页（DSH 设置 → Cognee 记忆），配置落盘
`~/.dsh/cognee-memory.json`，API Key 在 `~/.dsh/cognee-api-key`（`X-Api-Key`）。
