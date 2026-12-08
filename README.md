# Gmail Vault

基于 Cloudflare 全栈（Workers + D1 + R2 + Cron）与 Vue 3 + TypeScript + Hono 构建的个人 Gmail 账号 Web 管理后台。线上域名：`https://vault.example.com`。

> 架构设计、数据库 DDL、加密规范、API 契约与变更验证记录见 `docs/ARCHITECTURE.md`。

---

## 核心功能

1. **多格式批量导入与导出**
   - 内置 **14 种导入格式预设** 与 **7 种分隔符**（自动 / `----` / `|` / Tab / `:` / `;` / `,`），默认开启智能混排自动识别，兼容 `账号----密码----2FA----地区`、`账号----密码----辅助邮箱----2FA----地区` 及常见 2/3/4/5/6 段变体（含备注、`otpauth://` 与 `#` 注释行）。
   - 支持多行粘贴与 `.txt` 拖拽上传，导入前执行 Dry-Run 预检（合法 / 重复 / 异常行号定位，显示辅助邮箱与识别格式），支持导入时直接绑定标签。
   - 重复账号默认跳过，可选覆盖或仅补全空字段；导出支持按 13 种文本预设或 JSON 输出（需管理员二次密码确认）。
2. **多对多标签与独立视图**
   - 一个账号可绑定多个标签（如 `Antigravity`），支持自定义颜色、图标与描述。
   - 新建标签采用两步流程：创建后可选择从未分类号池查找、按地区/状态筛选并批量勾选账号加入（支持跨筛选保留勾选、跳过、仅加入或加入并查看）。
   - 每个标签拥有独立路由视图（如 `/tags/antigravity`），视图内新增/批量导入自动打标；删除标签仅解除关联，绝不删除账号。
3. **账号编辑与防误操作**
   - 密码与 2FA 密钥默认掩码脱敏，按需单条解密或一键复制（支持可配置的剪贴板自动清空）。
   - 内置 RFC 6238 实时 6 位 2FA 验证码与 30 秒倒计时（桌面端鼠标悬停即显、手机端轻触展示并复制，30 秒内内存缓存零重复请求）。
   - 右侧抽屉编辑（邮箱、密码、2FA、地区、辅助邮箱、状态、标签、备注），支持敏感字段修改历史快照、软删除回收站与乐观锁防覆盖。
4. **Cloudflare 三层备份**
   - **D1 Time Travel**：平台自动快照时间点回溯。
   - **Cron 自动归档 R2**：每日 `02:00 UTC`（北京时间 10:00）全量导出，经 `AES-256-GCM` 双重加密 + `SHA-256` 校验后写入 R2 `gmail-vault-backups`，自动保留 7 日 / 4 周 / 6 月。
   - **手动备份与安全恢复**：后台一键触发手动备份、下载 `.enc.json` 离线冷备；恢复需二次密码验证，写入前自动生成 `pre_restore` 保护快照。
5. **界面主题与管理员认证**
   - 支持「自动（跟随系统）/ 浅色 / 深色」三态主题实时切换，提供 `Ctrl+K` 全局搜索；自适应桌面端紧凑表格与手机端堆叠卡片布局。
   - 单管理员账密登录、`PBKDF2-SHA256`（100,000 次迭代）密码哈希、`HttpOnly; Secure; SameSite=Strict` 会话 Cookie、登录失败 5 次锁定 15 分钟、跨站 `Origin` 校验与操作审计日志。

---

## 技术栈

| 层级 | 选型 | 说明 |
| :--- | :--- | :--- |
| 前端 | Vue 3 + TypeScript + Vite | Composition API + 严格类型 |
| 样式与图标 | Tailwind CSS v4 + `lucide-vue-next` | 自定浅/深双主题中性色组件 |
| 状态与路由 | Pinia + Vue Router | 状态管理与独立标签路由 |
| 后端 | Cloudflare Workers + `Hono` | 前后端同域托管，无 CORS |
| 校验与模型 | `Zod` + `Drizzle ORM` | 入参校验与表结构定义 |
| 存储与调度 | Cloudflare D1 + R2 + Cron Triggers | Serverless 托管与定时加密归档 |
| 密码学 | Workers 原生 WebCrypto API | `AES-256-GCM`（含 AAD）与 `PBKDF2` |

---

## 目录结构

```text
.
├── docs/
│   └── ARCHITECTURE.md          # 架构设计、DDL、API 契约与追溯记录
├── migrations/
│   └── 0001_init.sql            # D1 9 张业务表与索引初始化脚本
├── scripts/
│   └── hash-password.mjs        # 本地生成密钥与 PBKDF2 密码哈希工具
├── shared/                      # 前后端共享类型、Zod 校验与多格式解析/导出器
├── worker/                      # Cloudflare Workers + Hono 后端
│   ├── db/                      # Drizzle schema
│   ├── lib/                     # accounts-query / audit / backup / crypto / history / response / totp
│   ├── middleware/              # auth / security
│   ├── routes/                  # auth / accounts / accounts-bulk / tags / backups / audit
│   └── index.ts                 # fetch 与 scheduled (Cron) 入口
├── web/                         # Vue 3 前端应用
│   ├── public/_headers          # 静态资源安全响应头（CSP / X-Frame-Options）
│   └── src/
│       ├── api/                 # 请求封装与接口定义
│       ├── components/          # 通用与业务组件
│       ├── composables/         # 剪贴板自动清空与 Toast 提示
│       ├── layouts/             # 主布局（侧边栏 + 顶栏 + 主题切换）
│       ├── router/              # 路由与登录守卫
│       ├── stores/              # auth / tags / prefs
│       ├── utils/               # 格式化与图标映射
│       └── views/               # 登录 / 账号与标签视图 / 回收站 / 备份与日志 / 设置
├── package.json
├── vite.config.ts
├── wrangler.jsonc               # Cloudflare Workers / D1 / R2 / Cron / 域名配置
└── README.md
```

---

## 环境变量与初始管理员设置

> **重要说明：本项目不包含任何默认初始密码、密钥或账号数据。** 首次本地运行或全新部署时，必须先运行 `npm run gen:secrets` 由你自行输入密码生成密钥与哈希，否则无法登录。

敏感密钥严禁写入仓库或 `wrangler.jsonc`，线上必须通过 `wrangler secret put`（或 `wrangler secret bulk`）注入：

| 变量名 | 类型 | 说明 |
| :--- | :--- | :--- |
| `MASTER_ENCRYPTION_KEY` | Secret | 32 字节随机密钥（Base64），用于数据库字段与 R2 备份 `AES-256-GCM` 加密 |
| `SESSION_SECRET` | Secret | 32 字节随机密钥（Base64），会话辅助密钥 |
| `ADMIN_USERNAME` | Secret | 初始管理员用户名（自定义，首次登录时自动写入 `admins` 表） |
| `ADMIN_PASSWORD_HASH` | Secret | 初始管理员 `PBKDF2-SHA256` 哈希（由 `npm run gen:secrets` 生成，登录后可在「设置」修改密码） |
| `APP_ENV` | Var | 环境标识（`development` / `production`） |

> **安全红线**：`MASTER_ENCRYPTION_KEY` **严禁**与备份文件存放在同一个 R2 存储桶或 Git 仓库中，请务必离线保存至密码管理器；主密钥丢失将导致密文与备份永久无法解密。

---

## 本地开发与首次部署

### 1. 本地开发

```bash
# 安装依赖（需要 Node.js 20+）
npm install

# 交互式输入你自己的管理员密码，生成随机密钥与哈希，将输出保存到根目录 .dev.vars（已忽略入库）
npm run gen:secrets

# 初始化本地 D1 数据库表结构
npm run db:migrate:local

# 启动本地开发（前端 :5173 + Worker :8787）
npm run dev
```

### 2. 全新部署到自己的 Cloudflare

```bash
# 1) 登录你自己的 Cloudflare 账号
npx wrangler login

# 2) 创建 D1 数据库与 R2 备份存储桶（需先在 Cloudflare 控制台开通 R2，免费 10GB/月）
npx wrangler d1 create gmail-vault-db
npx wrangler r2 bucket create gmail-vault-backups

# 3) 修改 wrangler.jsonc：
#    - 将 d1_databases[0].database_id 替换为上一步返回的真实 ID
#    - 将 routes[0].pattern 改为你托管在 Cloudflare 的域名（如 vault.example.com），或删除 routes 仅用 workers.dev

# 4) 执行远端建表迁移并部署代码
npm run db:migrate:remote
npm run deploy

# 5) 本地运行 npm run gen:secrets 生成你自己的密钥与密码哈希，然后逐项写入 Cloudflare Secret
npx wrangler secret put MASTER_ENCRYPTION_KEY
npx wrangler secret put SESSION_SECRET
npx wrangler secret put ADMIN_USERNAME
npx wrangler secret put ADMIN_PASSWORD_HASH
```

> 首次登录时系统会读取 `ADMIN_USERNAME` 与 `ADMIN_PASSWORD_HASH` 初始化唯一管理员；后续直接在后台「设置」修改密码即可（修改后自动踢出全部旧会话）。建议在 Cloudflare Zero Trust Access 外层叠加邮箱 OTP 访问控制。

### 3. 日常校验与更新部署

```bash
npm run typecheck
npm run build
npm run deploy
```

---

## 备份与恢复速查

- **自动备份**：Cron Trigger 每日 `02:00 UTC` 自动执行，写入 R2 `backups/daily/`。
- **手动备份**：后台 → 「备份与日志」 → 「立即备份」（写入 `backups/manual/`，不参与自动清理）。
- **离线冷备**：在「备份与日志」下载 `.enc.json` 加密快照至本地。
- **安全恢复**：选择云端快照或上传 `.enc.json` → 输入管理员密码确认 → 校验 `SHA-256` → 自动生成 `backups/pre-restore/` 回滚快照 → 写入恢复。

---

## 开发规范

- 单文件不超过 750 行；复用 `shared/` 类型、校验与解析逻辑。
- Git 按“功能/阶段”提交，提交信息格式：`阶段/功能名: 改动1; 改动2`。
