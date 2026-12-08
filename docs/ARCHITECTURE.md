# Gmail Vault 架构与开发设计文档

- **版本**：v1.0
- **技术方案**：方案 C — Vue 3 + TypeScript + `Hono`（Cloudflare Workers + D1 + R2 + Cron）
- **目标域名**：`example.com`（默认假设绑定 `vault.example.com`，可一键切换根域）
- **更新日期**：2026-12-08

---

## 1. 目标、约束与合理假设

### 1.1 目标
构建一个安全、炫酷、零服务器运维的个人 Gmail 账号 Web 管理后台，覆盖：
1. 标准 `账号----密码----2FA----地区` 单条/批量预检导入与受控导出。
2. 多对多标签管理与独立标签路由视图（如 `/tags/antigravity`）。
3. 默认脱敏的账号视图、实时 6 位 2FA 验证码、抽屉式编辑、修改历史快照与软删除回收站。
4. Cloudflare 三层备份（D1 Time Travel + Cron 自动 R2 加密归档 + 离线下载/安全恢复）。
5. 管理员账密登录认证、防爆破限流与全链路静态加密。

### 1.2 硬约束
- **单文件行数**：所有源码与文档单文件尽量不超过 **750 行**，超限前主动拆分模块。
- **代码复用**：前后端共用类型、Zod 校验规则与 `----` 解析器，统一收口在 `shared/`，禁止重复编写。
- **零明文存储**：数据库与 R2 备份中禁止出现明文密码与 2FA 密钥；服务端日志禁止打印敏感字段。
- **Workers Free 兼容**：密码哈希与加解密全部使用 Workers 原生 WebCrypto API，控制单次请求 CPU 耗时。
- **同源部署**：前端静态资源通过 Cloudflare Workers Static Assets 与 `/api/*` 同域托管，免除 CORS 风险。
- **Git 提交规范**：按“功能/阶段”提交，禁止碎提交；仅在改动完整、可验证、可回滚时提交；格式为 `阶段/功能名: 改动1; 改动2`。

### 1.3 合理假设（如与预期不符可随时调整）

| 编号 | 假设项 | 默认取值 | 调整影响 |
| :--- | :--- | :--- | :--- |
| A1 | 部署域名 | `vault.example.com`（保留 `example.com` 根域给其他用途） | 仅改 `wrangler.jsonc` 路由配置 |
| A2 | Cloudflare 套餐 | 按 Free 免费版限额兼容设计 | Paid 套餐可直接享受更长 Time Travel 与更高 CPU 配额 |
| A3 | 管理员体系 | 单管理员账号（数据库存储，支持后台改密） | `admins` 表预留主键，后续可扩展多角色 |
| A4 | 重复账号导入策略 | 默认 `skip`（跳过），界面支持切换 `overwrite` / `fill_empty` | 仅前端默认选项 |
| A5 | 导入字段 | 默认 4 段 `email----password----2fa----region`，可选开关兼容第 5 段 `recovery_email` | 解析器支持配置项 |
| A6 | 2FA 算法 | 标准 RFC 6238 TOTP（Base32、SHA-1、6 位、30 秒周期） | 兼容绝大多数 Google 2FA 导出密钥 |
| A7 | 包管理器 | 本机检测到 `node v26.6.0` + `npm 11.18.0`（无 `pnpm`），统一用 `npm` | 零额外安装成本 |
| A8 | R2 备份保留策略 | 保留 7 个日备 + 4 个周备 + 6 个月备；手动备份不自动清理 | 常量配置可调 |
| A9 | UI 默认主题 | 暗夜黑曜石毛玻璃（Dark Obsidian Glassmorphism） | 后续可扩亮色 CSS 变量 |

---

## 2. 系统总体架构

```text
[Browser: Vue 3 SPA]
        │  HTTPS (HttpOnly; Secure; SameSite=Strict Cookie)
        ▼
[Cloudflare Edge: DNS (example.com) + WAF + Rate Limit + 可选 Zero Trust Access]
        │
        ▼
[Cloudflare Worker: gmail-vault]
   ├── Static Assets ──► web/dist (Vue 3 静态资源 + SPA fallback)
   ├── /api/*        ──► Hono Router (安全头 / 鉴权 / Zod 校验 / 业务路由)
   │                        ├──► Cloudflare D1 (主数据库 + Time Travel)
   │                        └──► Cloudflare R2 (手动备份 / 下载 / 恢复)
   └── scheduled()   ──► Cron Trigger (0 2 * * * UTC)
                            └──► 导出 D1 → AES-256-GCM 加密 → 写入 R2 + 过期清理
```

- **同域请求流**：浏览器访问 `https://vault.example.com`，静态页与 `/api/*` 同源，无需配置宽松 CORS。
- **列表最小暴露**：`GET /api/accounts` 永不返回密码与 2FA 明文/密文，仅返回脱敏标记（`hasTotp: boolean`）；点击查看/复制时走受控单条接口。

---

## 3. 安全与加密设计

### 3.1 管理员认证
- **密码哈希**：使用 WebCrypto `PBKDF2-SHA256`，**100,000 次迭代** + 16 字节随机盐 + 32 字节派生输出（说明：Cloudflare Workers 原生 WebCrypto 对 PBKDF2 迭代次数上限为 `100,000`，超过会抛出 `NotSupportedError`）。
- **存储格式**：`pbkdf2$100000$<base64(salt)>$<base64(derived)>`，校验时采用**恒定时间比较**（constant-time equal）防止时序攻击。
- **首次引导**：`admins` 表为空时，首次登录/初始化从 `wrangler secret`（`ADMIN_USERNAME` + `ADMIN_PASSWORD_HASH`）惰性写入唯一管理员记录；后台改密后以 `admins` 表为准，并**立即撤销全部历史会话**。

### 3.2 会话管理与防爆破
- **会话机制**：登录成功生成 32 字节密码学随机 Token（Base64URL），数据库 `sessions` 仅存 `SHA-256(token)`（防止数据库只读泄露直接冒用会话）；响应下发 Cookie：`gv_session=<token>; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=86400`。
- **防爆破限流**：`login_attempts` 表按 `ip` 与 `username` 统计失败次数；**15 分钟内连续失败 5 次锁定 15 分钟**，成功登录清空计数。
- **二次密码确认**：以下高危操作必须附带当前管理员密码 `confirmPassword`：批量导出明文 `----`、执行备份恢复、彻底清空/永久删除回收站、修改管理员密码。

### 3.3 静态数据加密（AES-256-GCM）
- **密钥来源**：`MASTER_ENCRYPTION_KEY`（32 字节 Base64）存于 `wrangler secret`，预留 `key_version` 字段（初始 `1`）支持未来密钥轮换。
- **加密参数**：WebCrypto `AES-GCM`（256-bit Key + 每次独立随机 12 字节 IV + 128-bit Auth Tag）。
- **AAD 绑定**：每条敏感字段加密时绑定额外认证数据 `AAD = utf8("account:<account_id>:<field>")`，防止攻击者把 A 账号的密文复制到 B 账号行中绕过完整性校验。
- **密文格式**：`v<key_version>:<base64(iv)>:<base64(ciphertext_with_tag)>`。
- **加密字段范围**：`accounts.password_enc`、`accounts.totp_secret_enc`、`account_history.snapshot_enc`、以及整个 R2 备份载荷。

### 3.4 HTTP 安全头与脱敏
所有 `/api/*` 响应统一附加：
- `Cache-Control: no-store`
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: no-referrer`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- 页面响应附加 `Content-Security-Policy`（禁止内联脚本注入与第三方未授权外连）。

---

## 4. 数据库设计（Cloudflare D1 / SQLite）

共 **9 张表**，主键统一使用 `TEXT`（UUID v4 / ULID），时间统一使用 ISO-8601 UTC 字符串或 Unix 毫秒整数（本方案统一使用 **INTEGER Unix 毫秒时间戳**，便于索引排序与范围查询）。

```sql
-- 1. 管理员表
CREATE TABLE admins (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 2. 会话表（仅存 Token SHA-256 哈希）
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  ip TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  expires_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_admin ON sessions(admin_id);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);

-- 3. 登录失败限流表
CREATE TABLE login_attempts (
  key TEXT PRIMARY KEY,
  fail_count INTEGER NOT NULL DEFAULT 0,
  first_fail_at INTEGER NOT NULL,
  locked_until INTEGER NOT NULL DEFAULT 0
);

-- 4. Gmail 账号主表
CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_enc TEXT NOT NULL,
  totp_secret_enc TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT '',
  recovery_email TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'restricted', 'suspended', 'pending')),
  note TEXT NOT NULL DEFAULT '',
  key_version INTEGER NOT NULL DEFAULT 1,
  version INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE INDEX idx_accounts_deleted ON accounts(deleted_at);
CREATE INDEX idx_accounts_region ON accounts(region);
CREATE INDEX idx_accounts_status ON accounts(status);
CREATE INDEX idx_accounts_updated ON accounts(updated_at DESC);

-- 5. 标签表
CREATE TABLE tags (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  slug TEXT NOT NULL UNIQUE,
  color TEXT NOT NULL DEFAULT '#6366F1',
  icon TEXT NOT NULL DEFAULT 'tag',
  description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 6. 账号-标签多对多关联表（删标签只删关联，绝不删账号）
CREATE TABLE account_tags (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, tag_id)
);
CREATE INDEX idx_account_tags_tag ON account_tags(tag_id);

-- 7. 账号变更历史快照表（防手滑改错密码/2FA）
CREATE TABLE account_history (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('create', 'update', 'soft_delete', 'restore', 'import_overwrite')),
  changed_fields TEXT NOT NULL DEFAULT '[]',
  snapshot_enc TEXT NOT NULL,
  key_version INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_history_account ON account_history(account_id, created_at DESC);

-- 8. 备份记录表
CREATE TABLE backup_logs (
  id TEXT PRIMARY KEY,
  backup_type TEXT NOT NULL CHECK (backup_type IN ('daily', 'manual', 'pre_restore')),
  r2_key TEXT NOT NULL UNIQUE,
  file_size INTEGER NOT NULL DEFAULT 0,
  account_count INTEGER NOT NULL DEFAULT 0,
  tag_count INTEGER NOT NULL DEFAULT 0,
  checksum_sha256 TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('success', 'failed')),
  error_message TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_backups_created ON backup_logs(created_at DESC);

-- 9. 安全审计日志表
CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  target_id TEXT NOT NULL DEFAULT '',
  ip TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_audit_created ON audit_logs(created_at DESC);
```

---

## 5. 批量导入 / 导出解析规范

复用模块：`shared/parser.ts`（前端实时预览与后端严格校验共用同一套逻辑）。

1. **行切分**：按 `\r?\n` 切分，忽略纯空行与 `#` 开头注释行（保留原始 `lineNumber` 用于错误定位）。
2. **字段切分**：按 `----` 切分；默认要求 **4 段**：`email`、`password`、`totpSecret`、`region`；开启 `allowRecoveryEmail` 时允许第 5 段 `recoveryEmail`。若字段数不符则标记 `INVALID_FORMAT` 错误（避免密码意外含 `----` 被静默截断）。
3. **字段清洗与校验**：
   - `email`：`trim().toLowerCase()`，合法邮箱格式校验（允许可选提示非 `@gmail.com` / `@googlemail.com` 域名但不强制阻断，方便 Google Workspace 账号）。
   - `password`：非空，长度 `1..512`。
   - `totpSecret`：允许为空（标记 `hasTotp = false`）；若以 `otpauth://` 开头则提取 `secret` query 参数；去除空格与 `-` 后转大写，校验符合 Base32 `^[A-Z2-7]{8,}={0,6}$`。
   - `region`：`trim().toUpperCase()`，长度 `0..32`（常见 `US`、`HK`、`JP`、`SG`、`UK`）。
4. **重复处理**：
   - 文件内部重复：同批次后出现的重复邮箱标记 `DUPLICATE_IN_INPUT`。
   - 数据库已存在：标记 `DUPLICATE_IN_DB`，执行导入时按策略 `skip` / `overwrite` / `fill_empty` 处理；`overwrite` 前自动写入 `account_history` 旧快照。
5. **D1 批量写入限制**：为规避 SQLite/D1 单次绑定参数上限，后端按 **每批 40 条** 切分使用 `env.DB.batch([...])` 提交。

---

## 6. REST API 契约

### 6.1 统一响应格式
- 成功：`{ "ok": true, "data": ..., "meta": { "page": 1, "pageSize": 50, "total": 120 } }`
- 失败：`{ "ok": false, "error": { "code": "VALIDATION_ERROR", "message": "...", "details": ... } }`

### 6.2 端点清单（除 `/api/health` 与 `/api/auth/login` 外均需登录鉴权）

| 模块 | 方法与路径 | 说明 | 安全要求 |
| :--- | :--- | :--- | :--- |
| 系统 | `GET /api/health` | 健康检查（不暴露敏感配置） | 公开 |
| 认证 | `POST /api/auth/login` | 管理员账密登录，下发 Session Cookie | 公开 + 防爆破限流 |
| 认证 | `POST /api/auth/logout` | 退出登录并删除当前 Session | 需登录 |
| 认证 | `GET /api/auth/me` | 获取当前管理员信息与全局统计概览 | 需登录 |
| 认证 | `POST /api/auth/change-password` | 修改管理员密码并吊销全部旧会话 | 需登录 + 原密码校验 |
| 标签 | `GET /api/tags` | 标签列表（附带未删除账号实时计数、`totalCount`、`untaggedCount`、`trashCount`） | 需登录 |
| 标签 | `POST /api/tags` | 创建标签（自动生成唯一 `slug`） | 需登录 |
| 标签 | `PATCH /api/tags/:id` | 编辑标签名称/颜色/图标/描述/排序 | 需登录 |
| 标签 | `DELETE /api/tags/:id` | 删除标签（仅删关联，不删账号） | 需登录 |
| 账号 | `GET /api/accounts` | 分页列表（支持 `tag`、`untagged`、`region`、`status`、`q`、`trash`、`sort`） | 需登录（**不含明文密钥**） |
| 账号 | `POST /api/accounts` | 单条新增账号（可附带 `tagIds`） | 需登录 |
| 账号 | `POST /api/accounts/import/preview` | 批量文本 Dry-Run 预检（不落库） | 需登录 |
| 账号 | `POST /api/accounts/import/commit` | 执行批量导入（支持 `strategy`、`tagIds`） | 需登录 |
| 账号 | `POST /api/accounts/export` | 按筛选/ID 导出 `----` 文本或 JSON | 需登录 + **二次密码** |
| 账号 | `POST /api/accounts/batch-tags` | 批量账号添加/移除/替换标签 | 需登录 |
| 账号 | `PATCH /api/accounts/:id` | 编辑账号（带 `version` 乐观锁；改密/2FA 自动写历史） | 需登录 |
| 账号 | `DELETE /api/accounts/:id` | 软删除至回收站（`?permanent=true` 为彻底删除） | 彻底删除需二次密码 |
| 账号 | `POST /api/accounts/:id/restore` | 从回收站恢复账号 | 需登录 |
| 账号 | `GET /api/accounts/:id/secret` | 按需解密返回单条 `password` 与 `totpSecret`（写审计日志） | 需登录 |
| 账号 | `GET /api/accounts/:id/totp` | 服务端实时计算 6 位 TOTP 码与剩余秒数 | 需登录 |
| 账号 | `GET /api/accounts/:id/history` | 查看账号变更历史列表（按需解密某条旧快照） | 需登录 |
| 备份 | `GET /api/backups` | 备份记录列表（来自 `backup_logs`） | 需登录 |
| 备份 | `POST /api/backups/trigger` | 手动触发一次加密备份写入 R2 | 需登录 |
| 备份 | `GET /api/backups/:id/download` | 下载 `.enc.json` 加密备份文件 | 需登录 |
| 备份 | `POST /api/backups/restore` | 从指定 R2 备份或上传 `.enc.json` 恢复 | 需登录 + **二次密码** |
| 审计 | `GET /api/audit-logs` | 分页查看登录/解密/导出/备份/恢复审计日志 | 需登录 |

---

## 7. Cloudflare 三层备份与恢复流程

1. **层 1 — D1 Time Travel**：Cloudflare 平台自动维护（Free 约 7 天 / Paid 约 30 天，按控制台实时配额），支持 CLI `wrangler d1 time-travel restore` 按时间点回滚。
2. **层 2 — Cron 自动加密归档 R2**：
   - Cron 表达式：`0 2 * * *`（每日 UTC 02:00 / 北京时间 10:00）。
   - 对象命名：`backups/daily/YYYY-MM-DDTHH-mm-ssZ.enc.json`、`backups/manual/...`、`backups/pre-restore/...`。
   - **密文信封格式（`.enc.json`）**：
     ```json
     {
       "formatVersion": 1,
       "createdAt": 1796731200000,
       "keyVersion": 1,
       "accountCount": 42,
       "tagCount": 6,
       "checksumSha256": "<hex of plaintext canonical JSON>",
       "iv": "<base64 12 bytes>",
       "ciphertext": "<base64 AES-256-GCM ciphertext+tag>"
     }
     ```
   - 明文载荷包含：`accounts`（保留字段原值加密态，实现**双重加密**）、`tags`、`account_tags`、`account_history`（不含 `sessions` 与 `login_attempts`）。
   - 保留清理：仅作用于 `backups/daily/`，保留最近 **7 天每日 + 4 周每周日 + 6 月每月 1 日**，其余过期对象自动从 R2 与 `backup_logs` 清理。
3. **层 3 — 离线冷备与灾难恢复**：
   - 定期在后台下载 `.enc.json` 至本地；**`MASTER_ENCRYPTION_KEY` 单独离线保存**。
   - **安全恢复 5 步闭环**：校验二次密码 → 解析并 AES-GCM 解密信封 → 校验 `checksumSha256` 一致性 → **自动先生成 `pre_restore` 快照写入 R2** → 分批清空业务表并恢复写入 + 记录 `audit_logs`。

---

## 8. 前端页面与视觉规范

- **视觉语言**：暗夜黑曜石底色（`#09090B`）、分层毛玻璃面板（`bg-zinc-900/60 backdrop-blur-xl border-white/10`）、主强调色靛紫渐变（`#6366F1` → `#22D3EE`）、标签自定义霓虹色光晕；敏感文本/TOTP 统一使用等宽字体（`JetBrains Mono` / 系统等宽 fallback）。
- **页面路由**：
  - `/login`：居中动态光晕登录卡片、错误提示、锁定倒计时显示。
  - `/`：全部账号视图（顶部 KPI 卡片 + 搜索/地区/状态筛选 + 高密度表格 + 批量操作栏）。
  - `/untagged`：未分类账号独立视图。
  - `/tags/:slug`：标签独立视图（专属色光晕头图、标签统计、一键编辑标签、视图内新增/导入自动绑定该标签）。
  - `/trash`：回收站视图（一键恢复 / 二次密码永久删除）。
  - `/backups`：备份与审计中心（立即备份、备份列表、下载/恢复、安全审计日志 Tab）。
  - `/settings`：管理员安全设置（改密、剪贴板自动清空秒数、导出确认）。
- **核心复用组件**：`AppLayout`、`TagSidebar`、`AccountTable`、`AccountDrawer`、`BatchImportModal`、`ExportModal`、`TotpCell`、`TagBadge`、`TagFormModal`、`PasswordConfirmModal`、`CommandPalette`（`Ctrl+K`）。

---

## 9. 分阶段开发 Tasks、文件估算与验收

> 所有规划文件均为**长期项目文件（非临时）**，单文件估算均 **≤ 360 行**（远低于 750 行红线）。

### Stage 1：文档初始化（当前阶段 — 已完成）
- **改动文件**：`README.md`（141 行）、`docs/ARCHITECTURE.md`（413 行）。
- **验收**：覆盖全部 5 项需求、安全与备份方案、DDL、API 契约、域名 `example.com` 与分阶段计划。
- **Git 提交**：`文档/初始化: 新增 README.md; 新增架构与开发设计文档`

### Stage 2：项目脚手架与 D1 迁移（待确认执行）
| 文件路径 | 用途 | 估算行数 | 是否临时 |
| :--- | :--- | :---: | :---: |
| `.gitignore` | 忽略 `node_modules`、`dist`、`.wrangler`、`.dev.vars` | 30 | 否 |
| `package.json` | 依赖与 dev/build/typecheck/migrate/deploy 脚本 | 75 | 否 |
| `tsconfig.json` / `tsconfig.web.json` / `tsconfig.worker.json` | TS 严格类型配置 | 80 | 否 |
| `vite.config.ts` | Vue + Tailwind v4 + Worker 代理与打包配置 | 55 | 否 |
| `wrangler.jsonc` | Workers、Static Assets、D1、R2、Cron、域名配置 | 60 | 否 |
| `drizzle.config.ts` | Drizzle 迁移配置 | 20 | 否 |
| `.dev.vars.example` | 本地开发环境变量模板（不含真实密钥） | 15 | 否 |
| `scripts/hash-password.mjs` | 本地生成 `PBKDF2-SHA256` 管理员密码哈希与随机密钥 CLI | 60 | 否 |
| `migrations/0001_init.sql` | 9 张核心表与索引初始化 SQL | 140 | 否 |
| `shared/types.ts` | 前后端共享 DTO 与枚举类型 | 160 | 否 |
| `shared/schemas.ts` | 前后端共享 Zod 校验规则 | 180 | 否 |
| `shared/parser.ts` | `----` 格式解析、清洗与 Base32/otpauth 校验 | 180 | 否 |
- **验收**：`npm install` 成功；`npm run db:migrate:local` 成功创建 9 张表；`npm run typecheck` 零错误。
- **Git 提交**：`脚手架/初始化: 配置 Vue3 与 Workers 环境; 添加 D1 迁移与 shared 共享模块`

### Stage 3：后端核心 API（待确认执行）
| 文件路径 | 用途 | 估算行数 | 是否临时 |
| :--- | :--- | :---: | :---: |
| `worker/types.ts` | Worker `Env` 绑定与 Hono Context 类型 | 45 | 否 |
| `worker/db/schema.ts` | Drizzle SQLite schema 定义 | 190 | 否 |
| `worker/lib/response.ts` | 统一成功/错误响应与 AppError 工具 | 75 | 否 |
| `worker/lib/crypto.ts` | WebCrypto `PBKDF2` / `AES-256-GCM` / `SHA-256` / 随机生成 | 180 | 否 |
| `worker/lib/totp.ts` | RFC 6238 TOTP 生成与剩余秒数计算（WebCrypto HMAC-SHA1） | 110 | 否 |
| `worker/lib/audit.ts` | 审计日志写入与 IP/UA 提取封装 | 55 | 否 |
| `worker/lib/history.ts` | 账号敏感变更历史加密快照工具 | 80 | 否 |
| `worker/middleware/security.ts` | 安全响应头、统一异常捕获 | 70 | 否 |
| `worker/middleware/auth.ts` | Session Cookie 校验与管理员二次密码校验 | 110 | 否 |
| `worker/routes/auth.ts` | 登录（含限流与惰性初始化）、登出、me、改密 | 210 | 否 |
| `worker/routes/tags.ts` | 标签 CRUD + 账号计数聚合 + slug 生成 | 180 | 否 |
| `worker/routes/accounts.ts` | 账号 CRUD、乐观锁、软删恢复、按需解密、TOTP、历史 | 340 | 否 |
| `worker/routes/accounts-bulk.ts` | 批量预检、分批导入、二次认证导出、批量打标 | 260 | 否 |
| `worker/routes/audit.ts` | 审计日志分页查询 | 55 | 否 |
| `worker/index.ts` | Hono 路由装配 + Static Assets + scheduled Cron 入口 | 85 | 否 |
- **验收**：`wrangler dev` 本地跑通登录、限流、标签 CRUD、`----` 预检/导入/导出、解密、TOTP 生成与历史记录，列表接口确认零明文泄漏。
- **Git 提交**：`后端/核心API: 实现认证加密与限流; 完成账号标签及批量导入导出接口`

### Stage 4：Cloudflare R2 备份与 Cron 任务（待确认执行）
| 文件路径 | 用途 | 估算行数 | 是否临时 |
| :--- | :--- | :---: | :---: |
| `worker/lib/backup.ts` | 全量导出、双重加密信封、R2 上传、保留清理、pre-restore 与恢复 | 290 | 否 |
| `worker/routes/backups.ts` | 备份列表、手动触发、下载、二次密码恢复接口 | 150 | 否 |
- **验收**：手动触发备份写入本地 R2 模拟器并生成 `backup_logs`；模拟删改账号后执行恢复，验证自动生成 `pre_restore` 快照且数据 100% 还原；触发 Cron 调度无报错。
- **Git 提交**：`后端/备份系统: 新增 R2 加密归档与保留清理; 实现安全恢复与 Cron 定时任务`

### Stage 5：Vue 3 炫酷暗黑前端 UI（待确认执行）
| 文件路径 | 用途 | 估算行数 | 是否临时 |
| :--- | :--- | :---: | :---: |
| `web/index.html` & `web/src/main.ts` & `web/src/style.css` | 入口页、Tailwind v4 主题变量、毛玻璃与动效样式 | 180 | 否 |
| `web/src/App.vue` | 根组件 + Toast 通知容器 | 35 | 否 |
| `web/src/api/client.ts` | 统一 fetch 封装、错误码处理、401 自动跳登录 | 110 | 否 |
| `web/src/api/endpoints.ts` | 全量 API 类型安全调用封装 | 190 | 否 |
| `web/src/stores/auth.ts` & `web/src/stores/tags.ts` & `web/src/stores/prefs.ts` | Pinia 登录态、标签树计数、前端偏好（剪贴板清空秒数） | 210 | 否 |
| `web/src/router/index.ts` | 路由定义与登录守卫 | 90 | 否 |
| `web/src/composables/useClipboard.ts` | 一键复制 + 倒计时自动清空剪贴板 | 60 | 否 |
| `web/src/layouts/AppLayout.vue` | 响应式侧边栏 + 顶栏 + `Ctrl+K` 入口 | 160 | 否 |
| `web/src/components/TagSidebar.vue` | 固定视图 + 自定义标签列表（光晕色点 + 实时计数） | 170 | 否 |
| `web/src/components/AccountTable.vue` | 高密度账号表格、多选批量栏、按需显隐与复制 | 300 | 否 |
| `web/src/components/TotpCell.vue` | 实时 6 位 2FA 验证码 + 30 秒环形/条形倒计时 | 120 | 否 |
| `web/src/components/AccountDrawer.vue` | 滑出编辑/新增抽屉 + 变更历史 Tab | 320 | 否 |
| `web/src/components/BatchImportModal.vue` | `----` 粘贴/拖拽 + Dry-Run 预检表 + 标签/策略选择 | 280 | 否 |
| `web/src/components/ExportModal.vue` | 导出格式选择 + 二次密码确认 + 复制/下载 | 140 | 否 |
| `web/src/components/TagFormModal.vue` | 标签新增/编辑弹窗（颜色预设 + 图标） | 150 | 否 |
| `web/src/components/PasswordConfirmModal.vue` | 复用高危操作二次密码确认弹窗 | 100 | 否 |
| `web/src/components/CommandPalette.vue` | `Ctrl+K` 快速跳转标签与搜索账号 | 140 | 否 |
| `web/src/views/LoginView.vue` | 动态光晕暗黑登录页 | 160 | 否 |
| `web/src/views/AccountsView.vue` | 复用支撑全部账号 / 未分类 / 标签独立视图（专属头图与统计） | 260 | 否 |
| `web/src/views/TrashView.vue` | 回收站恢复与永久删除视图 | 140 | 否 |
| `web/src/views/BackupsView.vue` | 备份中心（触发/下载/恢复）+ 安全审计日志 Tab | 260 | 否 |
| `web/src/views/SettingsView.vue` | 管理员改密与安全偏好设置 | 150 | 否 |
- **验收**：`npm run typecheck && npm run build` 零错误零警告；核心交互（登录、导入 `----`、建 `Antigravity` 标签进独立视图、编辑、2FA 倒计时、手动备份与恢复、回收站）全流程验证通过。
- **Git 提交**：`前端/管理后台: 实现暗黑毛玻璃 UI; 完成账号标签视图与导入备份交互`

### Stage 6：Cloudflare 生产部署与上线验收（待确认执行）
- 创建生产 D1 (`gmail-vault-db`) 与 R2 (`gmail-vault-backups`)，更新 `wrangler.jsonc` 真实 ID 并绑定 `vault.example.com`（或 `example.com`）。
- 注入 4 项 `wrangler secret`，执行远端迁移并部署 Worker。
- 端到端线上验收：HTTPS 访问、管理员登录、创建/导入/标签独立视图、手动 R2 备份、验证 API 列表无明文泄露。
- **Git 提交**：`部署/Cloudflare: 绑定生产 D1 与 R2 配置; 接入 example.com 域名`

---

## 10. 变更与验证记录（Traceability Log）

| 阶段 | 日期 | 做了什么 | 为什么 | 如何验证 |
| :--- | :--- | :--- | :--- | :--- |
| Stage 1 | 2026-12-08 | 新增 `README.md` 与 `docs/ARCHITECTURE.md` | 锁定方案 C（Vue 3 + TS `Hono` + CF Workers/D1/R2/Cron）与域名 `example.com`，建立单一事实源、安全红线与分阶段可执行计划 | 校验两份文件存在、行数远低于 750 行、涵盖全部 5 项需求与假设/DDL/API/备份/Task 清单 |
| Stage 2 | 2026-12-08 | 初始化脚手架、D1 `0001_init.sql`（9 张表）、`scripts/hash-password.mjs` 与 `shared/` 共享模块 | 统一类型、Zod 校验与 `----` 解析器避免重复代码；适配 `wrangler@4.171.1` 与 `@cloudflare/workers-types@^5` | `npm install` 成功；`wrangler d1 migrations apply --local` 20 条 SQL 全部通过 |
| Stage 3 | 2026-12-08 | 实现 `worker/` 认证限流、WebCrypto 加密（PBKDF2 100k + AES-256-GCM/AAD）、TOTP、标签、账号 CRUD、批量导入导出与审计接口 | 零明文存储、防爆破、防 CSRF、乐观锁与变更历史保护 | `tsc -p tsconfig.worker.json --noEmit` 零错误；本地全链路 API 实测通过 |
| Stage 4 | 2026-12-08 | 实现 `worker/lib/backup.ts`、`worker/routes/backups.ts` 与 `worker/index.ts` Cron 入口 | 建立 R2 双重加密归档、7日/4周/6月保留清理与 `pre_restore` 安全恢复闭环 | 实测手动备份、密文下载、删标签保账号、恢复前自动 `pre_restore` 快照及 `/cdn-cgi/handler/scheduled` 定时日备全部通过 |
| Stage 5 | 2026-12-08 | 实现 `web/` Vue 3 暗夜黑曜石毛玻璃管理后台与 `web/public/_headers` 安全头 | 覆盖登录、全部/未分类/标签独立视图、实时 TOTP 倒计时、抽屉编辑与历史快照、`----` 预检导入、二次认证导出、回收站、R2 备份中心、`Ctrl+K` 搜索 | `npm run typecheck` 与 `npm run build` 零错误零警告；全部源码单文件 <= 624 行；28 项端到端测试全通过 |
| Stage 6 | 2026-12-08 | 创建生产 D1（`gmail-vault-db`，APAC）与 R2（`gmail-vault-backups`），更新 `wrangler.jsonc`，执行远端迁移，注入 4 项 Secret，部署并绑定 `vault.example.com` 与每日 Cron（`0 2 * * *` UTC） | 完成 Cloudflare 全栈生产上线与三层备份闭环 | 线上实测 `https://vault.example.com` 健康检查 200、首页 CSP 与 `X-Frame-Options: DENY`、未登录 401、登录下发 `HttpOnly+Secure+SameSite=Strict` Cookie、R2 手动加密备份 201 与密文下载 200、登出 200 |
| Stage 6.1 | 2026-12-08 | 扩展 `shared/parser.ts`、`shared/types.ts`、`shared/schemas.ts`、`worker/routes/accounts-bulk.ts` 与 `BatchImportModal.vue`，新增 14 种导入格式预设（含 `账号-密码-辅助邮箱-2FA-地区`）、7 种分隔符与智能混排自动识别，并支持导入备注 | 支持真实业务多来源 Gmail 文本格式零手工改写直接导入 | `typecheck`、`build`、多格式单元测试（含混排与 `----`/`|`/`Tab`/`:`）及线上部署后 `/api/accounts/import/preview` 实测通过 |
| Stage 6.2 | 2026-12-08 | 新增三态主题（跟随系统 / 明亮 / 暗黑，实时响应 `prefers-color-scheme`）并重塑视觉风格：移除紫青渐变、浮动光斑、霓虹阴影、`Sparkles` 模板图标、冗余宣传徽章与模板裸反引号，统一为克制高对比工具风 | 满足明亮/跟随系统需求并彻底去除 AI 模板味与痕迹 | `typecheck`、`build` 零错误零警告，线上部署后经 9222 浏览器实测浅色/深色/跟随系统与 `vault.example.com` 可用性 |
| Stage 6.3 | 2026-12-08 | 升级 `TagFormModal.vue` 新建标签流程为两步：创建后可选从未分类号池挑选账号加入该标签（复用现有 `untagged` 列表与 `batch-tags` 接口，支持关键词查找、地区/状态筛选、跨筛选保留勾选、全选当前结果、跳过/仅加入/加入并查看） | 创建标签后顺手从号池分配账号，减少来回切页操作 | `typecheck`、`build` 零错误零警告，文件 544 行（<= 750 行），线上部署后经 9222 浏览器确认向导弹窗渲染与健康检查通过 |
| Stage 6.4 | 2026-12-08 | 同步更新 `README.md` 与实际实现一致；复用 `shared/parser.ts` 预设为导出弹窗与接口补齐 13 种文本格式选择（含 `账-密-辅邮-2FA-区`）；清理 `AccountDrawer.vue` 模糊残留并将标签可选图标 `sparkles` 替换为 `bookmark` | 消除文档滞后、补齐 5 段格式对称导出并清除最后两处样式/图标残留 | `formatAccountLine` 单元测试、`typecheck`、`build` 零错误零警告、残留关键字全零扫描及线上重新部署健康检查通过 |
| Stage 7 | 2026-12-08 | 修复 Tailwind v4 `@layer components` 优先级与浅色 `[class*='bg-white/']` 误匹配；2FA 改为悬停即显（带 30s 内存缓存与点击复制，触屏轻触自动展示 12s 并复制）；合并压缩顶栏/统计/筛选栏为单行紧凑布局；为账号/回收站/备份与审计日志补齐移动端卡片列表；前端域名改为动态读取 `location.hostname`；完善 `README.md` 无默认密码与首次自部署指引并重新生成脱敏分享包 `gmail-vault-share-clean.zip` | 解决筛选框纵向堆叠与搜索图标重叠、去掉冗余按钮与留白、完整适配手机端并确保分享副本零密码/零账号/零部署信息且开箱可部署 | `typecheck`、`build`、`wrangler deploy`、9222 浏览器桌面端（1280×800）与手机端（390×844）截图及悬停 2FA 实测、ZIP 与 `git ls-files` 逐文件 SHA-256 核对（68/68 全覆盖）及敏感词全零扫描 |
