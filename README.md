# AI Roundtable

一个面向多模型协作与对抗讨论的 Web 应用。你可以把多个 AI 助手放进同一个工作台里，让它们围绕同一个问题协作输出，或者切到“擂台”模式进行多轮辩论。

## 功能概览

- 多 AI 圆桌协作聊天
- 多 AI 擂台辩论与裁判流程
- 每个模型独立配置 API Key、模型名、系统提示词
- 会话持久化与历史记录恢复
- 本地预览模式：不接数据库和真实模型也能跑通 UI

## 技术栈

- React 19 + Vite
- Express + tRPC
- Drizzle ORM
- Vitest
- pnpm

## 快速开始

### 1. 安装依赖

```bash
pnpm install
```

### 2. 配置环境变量

```bash
cp .env.example .env
```

说明：

- 只想本地预览界面时，可以保留 `DEV_AUTH_BYPASS=true`，并且不填写 `DATABASE_URL`。项目会自动进入内存模式，并对未配置 API Key 的模型返回本地 mock 响应。
- 需要真实登录、真实数据库或接入平台能力时，再补齐 `.env` 里的对应变量。
- 不要把 `.env` 或真实 API Key 提交到仓库。

### 3. 启动开发环境

```bash
pnpm dev
```

默认会启动在 `http://localhost:3000`。

## 常用命令

```bash
pnpm dev
pnpm check
pnpm test
pnpm build
pnpm db:push
```

## 环境变量

| 变量名 | 用途 | 是否必填 |
| --- | --- | --- |
| `PORT` | 本地端口 | 否 |
| `DEV_AUTH_BYPASS` | 开发环境跳过 OAuth 登录 | 否 |
| `VITE_APP_ID` | 应用 / OAuth 项目标识 | 生产必填 |
| `JWT_SECRET` | 会话签名密钥 | 生产必填 |
| `OAUTH_SERVER_URL` | OAuth 服务地址 | 生产必填 |
| `OWNER_OPEN_ID` | 默认管理员 OpenID | 生产建议配置 |
| `DATABASE_URL` | MySQL 连接串 | 持久化部署必填 |
| `BUILT_IN_FORGE_API_URL` | 平台代理 API 地址 | 按需 |
| `BUILT_IN_FORGE_API_KEY` | 平台代理 API Key | 按需 |

## 项目结构

```text
client/   前端页面与组件
server/   服务端路由、鉴权、流式聊天与平台集成
drizzle/  数据库 schema 与迁移
shared/   前后端共享类型与常量
```

## 开源说明

这个仓库默认不包含任何真实密钥、`.env` 文件、调试日志、构建产物或本地测试输出。部署时请通过你自己的环境变量注入 API Key 和数据库连接信息。
