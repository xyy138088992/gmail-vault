import { Hono } from 'hono';
import { runScheduledBackup } from './lib/backup';
import { AppError, fail, ok } from './lib/response';
import { requireAuth } from './middleware/auth';
import { attachPageSecurityHeaders, securityMiddleware } from './middleware/security';
import { accountRoutes } from './routes/accounts';
import { accountBulkRoutes } from './routes/accounts-bulk';
import { auditRoutes } from './routes/audit';
import { authRoutes } from './routes/auth';
import { backupRoutes } from './routes/backups';
import { tagRoutes } from './routes/tags';
import type { AppEnv, Env } from './types';

const app = new Hono<AppEnv>();

app.use('*', securityMiddleware);

app.get('/api/health', (c) =>
  ok(c, {
    status: 'ok',
    service: 'gmail-vault',
    timestamp: Date.now(),
  }),
);

app.route('/api/auth', authRoutes);

app.use('/api/tags', requireAuth);
app.use('/api/tags/*', requireAuth);
app.route('/api/tags', tagRoutes);

app.use('/api/accounts', requireAuth);
app.use('/api/accounts/*', requireAuth);
app.route('/api/accounts', accountBulkRoutes);
app.route('/api/accounts', accountRoutes);

app.use('/api/backups', requireAuth);
app.use('/api/backups/*', requireAuth);
app.route('/api/backups', backupRoutes);

app.use('/api/audit-logs', requireAuth);
app.use('/api/audit-logs/*', requireAuth);
app.route('/api/audit-logs', auditRoutes);

app.all('/api/*', (c) => fail(c, 404, 'NOT_FOUND', '接口不存在'));

app.all('*', async (c) => {
  if (c.env.ASSETS) {
    const assetRes = await c.env.ASSETS.fetch(c.req.raw);
    return attachPageSecurityHeaders(assetRes);
  }
  return fail(c, 404, 'ASSETS_NOT_FOUND', '静态资源未构建');
});

app.onError((err, c) => {
  if (err instanceof AppError) {
    return fail(c, err.status, err.code, err.message, err.details);
  }
  console.error('Unhandled worker error:', err instanceof Error ? err.name : 'unknown');
  return fail(c, 500, 'INTERNAL_ERROR', '服务器内部错误，请稍后重试');
});

export default {
  fetch: app.fetch,
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      runScheduledBackup(env).catch((err) => {
        console.error('Scheduled backup failed:', err instanceof Error ? err.name : 'unknown');
      }),
    );
  },
};
