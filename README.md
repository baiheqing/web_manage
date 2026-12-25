# 课业看板 ClassBoard（v2.0 极简 MVP）

大学课程小组（4-6 人）的作业提交看板：组长建组、建任务并分配负责人和截止日；负责人把任务推进 `TODO → DOING → DONE`（完成必填交付说明）；组长在「未交汇总」看谁没交、一键生成催办文案。

> 部署地址：待 P0-08 部署后填写。

## 冻结范围（v2.0）

| 项 | 数量 |
|---|---|
| 数据表 | 4：`users / groups / group_members / tasks` |
| 状态 | 3：`TODO / DOING / DONE` |
| 角色 | 2：组长（`groups.owner_id`）/ 组员（`group_members` 有行） |
| 接口 | 10 个（`/api/health`、认证 2、小组 4、任务 3） |
| 页面 | 3：`/login`、`/groups`、`/groups/:gid` |
| 测试用例 | T01–T12 |

## 技术栈

- 后端：Node.js 20 + Express 4 + Prisma + MySQL + Zod + bcryptjs + jsonwebtoken（ESM）
- 前端：Vue 3 + Vite + Element Plus + Pinia + Vue Router + Axios + dayjs
- 测试：vitest + supertest
- 部署：Docker Compose（web: nginx + api: Node + mysql:8.0）

## 目录结构

```
backend/
  prisma/            # schema.prisma、migrations、seed.js
  src/
    lib/             # prisma、auth、errors、response
    middleware/      # requireAuth、errorHandler
    domain/          # taskState.js（状态机唯一来源）
    schemas/         # zod 校验
    services/        # 业务与 Prisma 查询
    routes/          # 路由挂载
  tests/             # vitest + supertest
frontend/
  src/
    api/             # http.js 与各模块请求
    stores/          # auth（token + user）
    utils/           # format.js、reminder.js
    views/           # LoginView、GroupsView、BoardView
    components/      # 任务卡、弹窗、汇总面板
    router/          # 路由与守卫
    styles/          # 全局样式
docs/                # 接口、E-R、迭代、AI 使用记录、测试报告等
```

## 本地启动

前置：Node.js 20、本机 MySQL（开发用 `classboard`，测试用 `classboard_test`，utf8mb4）。

```bash
# 后端
cd backend
npm install
cp .env.example .env          # 填入本地 DATABASE_URL、JWT_SECRET
npx prisma migrate dev --name init
node prisma/seed.js           # 幂等
npm run dev                   # http://localhost:3000
npm test                      # vitest + supertest

# 前端
cd frontend
npm install
npm run dev                   # http://localhost:5173（/api 代理到 3000）
npm run build
npm test                      # node --test：utils/format.js 与 utils/reminder.js 纯函数单测（零依赖）
```

生产形态（仅服务器）：先按根目录 `.env.example` 创建 `.env`（`MYSQL_ROOT_PASSWORD`、`MYSQL_PASSWORD`、`JWT_SECRET`、`CORS_ORIGIN` 等，`.env` 不入库），再 `docker compose up -d --build`，随后 `docker compose exec api node prisma/seed.js`；入口脚本自动执行 `prisma migrate deploy`。

## 演示账号（虚构，仅演示用）

| 账号 | 密码 | 角色 |
|---|---|---|
| `leader01` | `Passw0rd1` | 组长（王组长，软件工程 第 3 小组） |
| `member01` | `Passw0rd1` | 组员（李四） |
| `member02` | `Passw0rd1` | 组员（张三） |
| `member03` | `Passw0rd1` | 组员（赵五） |

演示小组邀请码：`K7M2QX`（由 seed 生成）。

## 文档

规划与契约文档保存在本地项目根目录（暂不入库）：`项目总体规划说明书.md`、`公网与部署说明.md`、`AGENTS.md` 等；过程记录在 `docs/`。
