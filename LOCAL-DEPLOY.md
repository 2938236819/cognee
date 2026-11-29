# Cognee 本地部署说明

部署位置：`/Volumes/PSSD/docker/cognee`
自有 fork：[2938236819/cognee](https://github.com/2938236819/cognee)，本地改动在 **`local/dsh`** 分支
上游仓库：[topoteretes/cognee](https://github.com/topoteretes/cognee)（Apache-2.0，v1.6.11）

```bash
git remote -v          # origin = 自己的 fork，upstream = 上游
git log --oneline -2   # local/dsh 分支上是本地适配 commit
```

升级流程：GitHub 上对 fork 的 `main` 点 **Sync fork** → 本地 `git fetch origin && git rebase origin/main`
→ 冲突处按本节「本地适配」重放 → `docker compose -f docker-compose.local.yml up -d --build`。

## 访问

| 入口 | 地址 |
| - | - |
| 管理界面 | http://localhost:3000 |
| REST API | http://localhost:8000 （OpenAPI: `/openapi.json`，Swagger: `/docs`） |

登录账号：`admin@cognee.dev`，密码见部署时输出（存在 `server/.env` 的 `DEFAULT_USER_PASSWORD`）。

## 架构

只跑两个容器，数据库全部内嵌，没有 neo4j / postgres / redis：

| 容器 | 镜像 | 端口 | 作用 |
| - | - | - | - |
| `cognee` | `cognee-cognee` | 8000 | API + 流水线（SQLite 元数据 + LanceDB 向量 + Ladybug 图） |
| `cognee-frontend` | `cognee-frontend` | 3000 | Next.js 管理界面 |

数据持久化在两个命名卷：`cognee_system`（SQLite / 图库 / 向量库）、`cognee_data`。

## 模型配置

复用本机 opencode.ai 的 OpenAI 兼容网关（`server/.env` / 根目录 `.env`）：

```
LLM_PROVIDER=custom
LLM_MODEL=openai/deepseek-v4.1-flash
LLM_ENDPOINT=https://opencode.ai/inference/openai/v1

EMBEDDING_PROVIDER=openai
EMBEDDING_MODEL=openai/bge-m3
EMBEDDING_ENDPOINT=https://opencode.ai/inference/openai/v1
EMBEDDING_DIMENSIONS=1024
LITELLM_DROP_PARAMS=true      # bge-m3 不接受 dimensions 参数
```

## 相对上游的本地适配（4 个文件，未改动上游任何源码）

1. **`Dockerfile.local`**（新增）：不用官方 Dockerfile —— 它依赖 `ghcr.io` 两个基础镜像（国内拉不动），并会装
   CPU 版 torch + GLiNER 本地抽取模型（约 2GB）。这里改成 `python:3.12-slim` + 阿里云 PyPI，
   只装核心依赖，抽取走远程 LLM。
2. **`cognee-frontend/Dockerfile.local`**（新增）：去掉官方里 digest 固定死的 `node:22-alpine`
   （国内镜像源通常不缓存该 digest），`npm ci` 走 npmmirror。
3. **`docker-compose.local.yml`**（新增）：只起 API + UI；上游 `docker-compose.yml` 原样保留
   （含 neo4j/postgres/redis/mcp 等 profile），方便对照升级。
4. **`.env`**：模型走网关；固定 `FASTAPI_USERS_JWT_SECRET` 等三个密钥（否则每次重启随机生成，
   已登录的 token 会失效）。

## 常用命令

```bash
cd /Volumes/PSSD/docker/cognee
docker compose -f docker-compose.local.yml ps
docker compose -f docker-compose.local.yml logs -f cognee
docker compose -f docker-compose.local.yml up -d --build     # 改代码后重建
docker compose -f docker-compose.local.yml down              # 保留数据卷
docker compose -f docker-compose.local.yml down -v           # ⚠️ 连记忆一起删
```

## 界面里有什么

`/dashboard`、`/knowledge-graph`（图谱可视化）、`/datasets`、`/search`、`/sessions`、
`/memory-gap-analysis`、`/analytics`、`/api-keys`、`/connections`、`/integrations`、
`/skills`、`/settings`、`/activity`。

## 「纠正」记忆的能力边界（重要）

Cognee 的纠正是**数据项 / 数据集粒度**，不是逐条三元组编辑：

| 想做的事 | 怎么做 |
| - | - |
| 删除某条原始记忆 | `DELETE /api/v1/datasets/{dataset_id}/data/{data_id}` |
| 清空 / 删除整个数据集 | `DELETE /api/v1/datasets/{dataset_id}`、`DELETE /api/v1/delete` |
| 重新抽取 | 删掉原数据项后重新 `POST /api/v1/add` + `POST /api/v1/cognify` |
| 调整抽取结构 | `PATCH /api/v1/update`、`PUT /api/v1/datasets/{id}/schema`（自定义 schema/ontology） |

图谱节点本身没有「编辑这一条」的接口。所以「发现记错了」→ 删数据项 → 重新 cognify，是主要路径。
看的能力很强（图谱 + 数据集 + 来源），改的能力是「重来一遍」而不是「改一个字」。

## 已修补的上游「导流桩」（重要）

Cognee 的开源版**后端是完整的**，但前端有 3 个模块被写成了空壳，点了会提示
"requires Cognee Cloud"：

| 文件 | 上游行为 | 现在 |
| - | - | - |
| `src/modules/apiKeys/getApiKeys.ts` | 无条件 `return []`（列表永远空） | 调 `GET /v1/auth/api-keys` |
| `src/modules/apiKeys/createAPIKey.ts` | `console.warn` + 返回错误 | 调 `POST /v1/auth/api-keys` |
| `src/modules/apiKeys/deleteAPIKey.ts` | 只打 `console.warn` | 调 `DELETE /v1/auth/api-keys/{id}` |
| `src/app/(app)/api-keys/ApiKeysPage.tsx` | 调用时不传 instance | 3 处调用补传 `cogniInstance` |

**升级时会被上游覆盖，需要重新打这个补丁**（`git diff` 或对照本节）。

### 哪些是「真云功能」，修不了也不该修

这些页面依赖云端的计费/使用统计，本地没有对应数据源，属于正常的 SaaS 功能，
不是「假锁」：

- `Activity`（调用流水统计）
- `Analytics` 的 Cost Savings / Memory Coverage 面板
- `Memory Gap Analysis`（覆盖率分析）
- Overview 上的 "Live memory graph is a Cognee Cloud feature" 卡片
  （注意：左侧导航的 **Graph 页面本身是本地的**，调 `/v1/datasets/{id}/graph`）

## 已知警告（不影响功能）

启动日志里有一条 `Could not load a matching tokenizer for openai embedding model 'openai/bge-m3'`，
随后 **回退到 TikToken**。影响仅限于分块大小估算（近似），检索与写入不受影响。

## 升级

```bash
cd /Volumes/PSSD/docker/cognee
git status          # 若已 init 仓库
# 拉新版本（tar 包方式下载，见部署记录）
docker compose -f docker-compose.local.yml up -d --build
```


## 接入 DSH（自动召回 / 自动捕获）

插件：`@wfm-cn/dsh-cognee-memory`
仓库：https://github.com/2938236819/dsh-plugins/tree/main/packages/cognee-memory

它是 **DSH 宿主插件**，不是 MCP——MCP 只能让模型主动调工具，做不到每轮自动注入。

| 能力 | 钩子 | 默认 |
| - | - | - |
| 自动召回（检索后注入上下文） | `system-prompt/assemble` | 开 |
| 自动捕获（对话写回数据集） | `session/event` | 开 |
| `cognee_search` / `cognee_remember` / `cognee_cognify` | — | 始终可用 |

### API Key

```bash
printf '%s' '<cognee api key>' > ~/.dsh/cognee-api-key && chmod 600 ~/.dsh/cognee-api-key
```

Cognee 的鉴权头是 **`X-Api-Key`**（`Authorization: Bearer <key>` 会 401，只有 JWT 走 Bearer）。

### 配置

`~/.dsh/profiles/desktop/package.json` 的 `dsh.profile.bundles` 里已加入
`@wfm-cn/dsh-cognee-memory`；参数在插件自带的 `cordis.patch.yml`：

```yaml
autoRecall: true     # 关掉就只留工具
autoCapture: true    # 关掉就不写回
topK: 3
maxChars: 400
timeoutMs: 3000
searchType: CHUNKS   # GRAPH_COMPLETION 会再走一次 LLM
```

改完重启 DSH 生效。

### 与 tdai 的关系

两者并存，注入位置不同：tdai 走 model provider 注入对话记忆，本插件走
`system-prompt/assemble` 注入知识片段。若发现上下文重复，把 `autoRecall` 关掉即可。

### 不自动建图的原因

自动捕获只做 `add`（切片 + 向量化，秒级），不跑 `cognify`（要 LLM 建图，几秒到几分钟）。
需要让新写入的内容进入知识图谱时，显式调 `cognee_cognify`，或以后加定时任务。
