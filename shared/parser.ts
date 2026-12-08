import type {
  ImportDelimiterId,
  ImportFieldKey,
  ImportFormatId,
  ImportFormatPreset,
  ParsedAccountLine,
} from './types';

export const ACCOUNT_DELIMITER = '----';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BASE32_REGEX = /^[A-Z2-7]{8,}={0,6}$/;
const REGION_REGEX = /^[A-Z0-9_-]{0,32}$/;
const SHORT_REGION_REGEX = /^[A-Za-z]{2,4}(?:[-_][A-Za-z0-9]{1,4})?$/;

export const IMPORT_DELIMITERS: ReadonlyArray<{
  id: ImportDelimiterId;
  label: string;
  value: string | null;
}> = [
  { id: 'auto', label: '自动识别 (---- / | / Tab / ; / :)', value: null },
  { id: '----', label: '四横杠 (----)', value: '----' },
  { id: '|', label: '竖线 (|)', value: '|' },
  { id: 'tab', label: '制表符 (Tab)', value: '\t' },
  { id: ':', label: '冒号 (:)', value: ':' },
  { id: ';', label: '分号 (;)', value: ';' },
  { id: ',', label: '逗号 (,)', value: ',' },
];

export const IMPORT_FORMAT_PRESETS: readonly ImportFormatPreset[] = [
  {
    id: 'auto',
    label: '智能自动识别（支持多种格式混排）',
    shortLabel: '智能识别',
    fields: [],
    example:
      'demo01@gmail.com----cV***v----ED6H***V4BKR55B2----US\ndemo02@gmail.com----ko***hu----backup@gmail.com----J3D2WFX***VZWRPW26MQ----us',
    featured: true,
  },
  {
    id: 'email_pass_2fa_region',
    label: '4段：账号 - 密码 - 2FA - 地区',
    shortLabel: '账-密-2FA-区',
    fields: ['email', 'password', 'totpSecret', 'region'],
    example: 'demo01@gmail.com----cV***v----ED6H***V4BKR55B2----US',
    featured: true,
  },
  {
    id: 'email_pass_recovery_2fa_region',
    label: '5段：账号 - 密码 - 辅助邮箱 - 2FA - 地区',
    shortLabel: '账-密-辅邮-2FA-区',
    fields: ['email', 'password', 'recoveryEmail', 'totpSecret', 'region'],
    example: 'demo02@gmail.com----ko***hu----backup@gmail.com----J3D2WFX***VZWRPW26MQ----us',
    featured: true,
  },
  {
    id: 'email_pass_2fa_region_recovery',
    label: '5段：账号 - 密码 - 2FA - 地区 - 辅助邮箱',
    shortLabel: '账-密-2FA-区-辅邮',
    fields: ['email', 'password', 'totpSecret', 'region', 'recoveryEmail'],
    example: 'demo03@gmail.com----Pass#123----JBSWY3DPEHPK3PXP----US----backup@gmail.com',
  },
  {
    id: 'email_pass_2fa_recovery_region',
    label: '5段：账号 - 密码 - 2FA - 辅助邮箱 - 地区',
    shortLabel: '账-密-2FA-辅邮-区',
    fields: ['email', 'password', 'totpSecret', 'recoveryEmail', 'region'],
    example: 'demo04@gmail.com----Pass#123----JBSWY3DPEHPK3PXP----backup@gmail.com----JP',
  },
  {
    id: 'email_pass_recovery_region_2fa',
    label: '5段：账号 - 密码 - 辅助邮箱 - 地区 - 2FA',
    shortLabel: '账-密-辅邮-区-2FA',
    fields: ['email', 'password', 'recoveryEmail', 'region', 'totpSecret'],
    example: 'demo05@gmail.com----Pass#123----backup@gmail.com----US----JBSWY3DPEHPK3PXP',
  },
  {
    id: 'email_pass_recovery_2fa',
    label: '4段：账号 - 密码 - 辅助邮箱 - 2FA',
    shortLabel: '账-密-辅邮-2FA',
    fields: ['email', 'password', 'recoveryEmail', 'totpSecret'],
    example: 'demo06@gmail.com----Pass#123----backup@gmail.com----JBSWY3DPEHPK3PXP',
    featured: true,
  },
  {
    id: 'email_pass_recovery_region',
    label: '4段：账号 - 密码 - 辅助邮箱 - 地区',
    shortLabel: '账-密-辅邮-区',
    fields: ['email', 'password', 'recoveryEmail', 'region'],
    example: 'demo07@gmail.com----Pass#123----backup@gmail.com----US',
  },
  {
    id: 'email_pass_region_2fa',
    label: '4段：账号 - 密码 - 地区 - 2FA',
    shortLabel: '账-密-区-2FA',
    fields: ['email', 'password', 'region', 'totpSecret'],
    example: 'demo08@gmail.com----Pass#123----US----JBSWY3DPEHPK3PXP',
  },
  {
    id: 'email_pass_2fa',
    label: '3段：账号 - 密码 - 2FA',
    shortLabel: '账-密-2FA',
    fields: ['email', 'password', 'totpSecret'],
    example: 'demo09@gmail.com----Pass#123----JBSWY3DPEHPK3PXP',
  },
  {
    id: 'email_pass_recovery',
    label: '3段：账号 - 密码 - 辅助邮箱',
    shortLabel: '账-密-辅邮',
    fields: ['email', 'password', 'recoveryEmail'],
    example: 'demo10@gmail.com----Pass#123----backup@gmail.com',
  },
  {
    id: 'email_pass',
    label: '2段：账号 - 密码',
    shortLabel: '账-密',
    fields: ['email', 'password'],
    example: 'demo11@gmail.com----Pass#123',
  },
  {
    id: 'email_pass_2fa_region_note',
    label: '5段：账号 - 密码 - 2FA - 地区 - 备注',
    shortLabel: '账-密-2FA-区-备注',
    fields: ['email', 'password', 'totpSecret', 'region', 'note'],
    example: 'demo12@gmail.com----Pass#123----JBSWY3DPEHPK3PXP----US----主力号',
  },
  {
    id: 'email_pass_recovery_2fa_region_note',
    label: '6段：账号 - 密码 - 辅助邮箱 - 2FA - 地区 - 备注',
    shortLabel: '账-密-辅邮-2FA-区-备注',
    fields: ['email', 'password', 'recoveryEmail', 'totpSecret', 'region', 'note'],
    example: 'demo13@gmail.com----Pass#123----backup@gmail.com----JBSWY3DPEHPK3PXP----US----主力号',
  },
];

const PRESET_MAP = new Map<ImportFormatId, ImportFormatPreset>(
  IMPORT_FORMAT_PRESETS.map((p) => [p.id, p]),
);

export function getImportFormatPreset(id: ImportFormatId): ImportFormatPreset {
  return PRESET_MAP.get(id) ?? IMPORT_FORMAT_PRESETS[0];
}

export interface NormalizeTotpResult {
  secret: string;
  error?: string;
}

export function normalizeTotpSecret(raw: string): NormalizeTotpResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { secret: '' };
  }

  let candidate = trimmed;
  if (candidate.toLowerCase().startsWith('otpauth://')) {
    try {
      const parsed = new URL(candidate);
      const extracted = parsed.searchParams.get('secret');
      if (!extracted) {
        return { secret: '', error: 'otpauth 链接缺少 secret 参数' };
      }
      candidate = extracted;
    } catch {
      return { secret: '', error: 'otpauth 链接格式无效' };
    }
  }

  const cleaned = candidate.replace(/[\s-]+/g, '').toUpperCase();
  if (!BASE32_REGEX.test(cleaned)) {
    return { secret: '', error: '2FA 密钥须为合法 Base32 字符（至少 8 位 A-Z / 2-7）' };
  }

  return { secret: cleaned };
}

function looksLikeEmail(value: string): boolean {
  return EMAIL_REGEX.test(value.trim());
}

function looksLikeTotp(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.toLowerCase().startsWith('otpauth://')) return true;
  const cleaned = trimmed.replace(/[\s-]+/g, '').toUpperCase();
  return BASE32_REGEX.test(cleaned);
}

function looksLikeShortRegion(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length > 0 && SHORT_REGION_REGEX.test(trimmed) && trimmed.length <= 7;
}

function resolveDelimiter(line: string, delimiter: ImportDelimiterId): string | null {
  if (delimiter !== 'auto') {
    const found = IMPORT_DELIMITERS.find((d) => d.id === delimiter);
    return found?.value ?? ACCOUNT_DELIMITER;
  }
  if (line.includes('----')) return '----';
  if (line.includes('|')) return '|';
  if (line.includes('\t')) return '\t';
  if (line.includes(';')) return ';';
  if (line.includes(',') && !line.includes(' ')) return ',';
  if (line.includes(':') && !line.toLowerCase().includes('otpauth://')) return ':';
  return null;
}

function detectFormatForParts(parts: string[]): ImportFormatId | null {
  const len = parts.length;
  const p2 = (parts[2] ?? '').trim();
  const p3 = (parts[3] ?? '').trim();
  const p4 = (parts[4] ?? '').trim();

  if (len === 2) return 'email_pass';

  if (len === 3) {
    if (looksLikeEmail(p2)) return 'email_pass_recovery';
    return 'email_pass_2fa';
  }

  if (len === 4) {
    if (looksLikeEmail(p2)) {
      if (looksLikeTotp(p3) && !looksLikeShortRegion(p3)) return 'email_pass_recovery_2fa';
      return 'email_pass_recovery_region';
    }
    if (looksLikeShortRegion(p2) && looksLikeTotp(p3)) {
      return 'email_pass_region_2fa';
    }
    return 'email_pass_2fa_region';
  }

  if (len === 5) {
    if (looksLikeEmail(p2)) {
      if (looksLikeShortRegion(p3) && looksLikeTotp(p4)) {
        return 'email_pass_recovery_region_2fa';
      }
      return 'email_pass_recovery_2fa_region';
    }
    if (looksLikeEmail(p4)) return 'email_pass_2fa_region_recovery';
    if (looksLikeEmail(p3)) return 'email_pass_2fa_recovery_region';
    return 'email_pass_2fa_region_note';
  }

  if (len === 6) {
    if (looksLikeEmail(p2)) return 'email_pass_recovery_2fa_region_note';
    return null;
  }

  return null;
}

export const EXPORT_FORMAT_PRESETS: readonly ImportFormatPreset[] = IMPORT_FORMAT_PRESETS.filter(
  (p) => p.id !== 'auto',
);

export function formatAccountLine(item: {
  email: string;
  password: string;
  totpSecret: string;
  region: string;
  recoveryEmail?: string;
  note?: string;
  lineFormat?: ImportFormatId;
  includeRecoveryEmail?: boolean;
}): string {
  const targetId: ImportFormatId =
    item.lineFormat && item.lineFormat !== 'auto'
      ? item.lineFormat
      : item.includeRecoveryEmail
        ? 'email_pass_2fa_region_recovery'
        : 'email_pass_2fa_region';
  const preset = getImportFormatPreset(targetId);
  const values: Record<ImportFieldKey, string> = {
    email: item.email,
    password: item.password,
    totpSecret: item.totpSecret || '',
    region: item.region || '',
    recoveryEmail: item.recoveryEmail || '',
    note: (item.note || '').replace(/[\r\n]+/g, ' ').trim(),
  };
  return preset.fields.map((field) => values[field]).join(ACCOUNT_DELIMITER);
}

export function slugifyTagName(name: string): string {
  const ascii = name
    .trim()
    .toLowerCase()
    .replace(/['"`]/g, '')
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '');

  const latinOnly = ascii
    .replace(/[^\x00-\x7F]+/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (latinOnly.length >= 2) {
    return latinOnly.slice(0, 48);
  }
  return ascii
    ? `tag-${shortHash(name.trim().toLowerCase())}`
    : `tag-${shortHash(String(Date.now()))}`;
}

function shortHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36).slice(0, 8);
}

function makeErrorLine(
  lineNumber: number,
  email: string,
  errorMessage: string,
  extra?: Partial<Pick<ParsedAccountLine, 'region' | 'recoveryEmail' | 'note' | 'detectedFormat' | 'warnings'>>,
): ParsedAccountLine {
  return {
    lineNumber,
    rawMasked: `${email || 'invalid'}----••••••••----••••----${extra?.region || '-'}`,
    email,
    password: '',
    totpSecret: '',
    region: extra?.region ?? '',
    recoveryEmail: extra?.recoveryEmail ?? '',
    note: extra?.note ?? '',
    detectedFormat: extra?.detectedFormat,
    warnings: extra?.warnings ?? [],
    status: 'error',
    errorMessage,
  };
}

export interface ParseImportOptions {
  formatPreset?: ImportFormatId;
  delimiter?: ImportDelimiterId;
  allowRecoveryEmail?: boolean;
  maxLines?: number;
}

export function parseImportText(
  rawText: string,
  options: ParseImportOptions = {},
): ParsedAccountLine[] {
  const requestedFormat: ImportFormatId = options.formatPreset ?? 'auto';
  const requestedDelimiter: ImportDelimiterId = options.delimiter ?? 'auto';
  const maxLines = options.maxLines ?? 2000;
  const rawLines = rawText.split(/\r?\n/);
  const seenEmails = new Set<string>();
  const results: ParsedAccountLine[] = [];

  for (let i = 0; i < rawLines.length; i += 1) {
    const lineNumber = i + 1;
    const line = rawLines[i].trim();
    if (!line || line.startsWith('#')) {
      continue;
    }

    if (results.length >= maxLines) {
      results.push(makeErrorLine(lineNumber, '', `单次最多导入 ${maxLines} 条记录`));
      break;
    }

    const sep = resolveDelimiter(line, requestedDelimiter);
    if (!sep) {
      results.push(
        makeErrorLine(lineNumber, '', '未检测到有效分隔符（支持 ---- / | / Tab / ; / :）'),
      );
      continue;
    }

    const parts = line.split(sep);
    let formatId: ImportFormatId | null = requestedFormat;

    if (formatId === 'auto') {
      formatId = detectFormatForParts(parts);
      if (!formatId) {
        results.push(
          makeErrorLine(
            lineNumber,
            (parts[0] ?? '').trim().toLowerCase(),
            `无法自动识别 ${parts.length} 段格式，请手动选择对应预设`,
          ),
        );
        continue;
      }
    }

    const preset = getImportFormatPreset(formatId);
    const hasTrailingNote = preset.fields[preset.fields.length - 1] === 'note';
    const countValid = hasTrailingNote
      ? parts.length >= preset.fields.length
      : parts.length === preset.fields.length;

    if (!countValid) {
      results.push(
        makeErrorLine(
          lineNumber,
          (parts[0] ?? '').trim().toLowerCase(),
          `字段数不匹配：检测到 ${parts.length} 段，预设「${preset.shortLabel}」需要 ${preset.fields.length} 段`,
          { detectedFormat: formatId },
        ),
      );
      continue;
    }

    const mapped: Record<ImportFieldKey, string> = {
      email: '',
      password: '',
      totpSecret: '',
      region: '',
      recoveryEmail: '',
      note: '',
    };

    preset.fields.forEach((field, idx) => {
      if (field === 'note' && idx === preset.fields.length - 1 && parts.length > preset.fields.length) {
        mapped.note = parts.slice(idx).join(sep).trim();
      } else {
        mapped[field] = (parts[idx] ?? '').trim();
      }
    });

    const email = mapped.email.toLowerCase();
    const password = mapped.password;
    const region = mapped.region.toUpperCase();
    const recoveryEmail = mapped.recoveryEmail.toLowerCase();
    const note = mapped.note.slice(0, 4000);
    const warnings: string[] = [];

    if (!EMAIL_REGEX.test(email) || email.length > 254) {
      results.push(
        makeErrorLine(lineNumber, email, '邮箱格式无效', {
          region,
          recoveryEmail,
          note,
          detectedFormat: formatId,
        }),
      );
      continue;
    }

    if (!email.endsWith('@gmail.com') && !email.endsWith('@googlemail.com')) {
      warnings.push('非 @gmail.com 域名');
    }

    if (!password || password.length > 512) {
      results.push(
        makeErrorLine(lineNumber, email, '密码不能为空且不超过 512 字符', {
          region,
          recoveryEmail,
          note,
          detectedFormat: formatId,
          warnings,
        }),
      );
      continue;
    }

    const totpCheck = normalizeTotpSecret(mapped.totpSecret);
    if (totpCheck.error) {
      results.push(
        makeErrorLine(lineNumber, email, totpCheck.error, {
          region,
          recoveryEmail,
          note,
          detectedFormat: formatId,
          warnings,
        }),
      );
      continue;
    }
    if (!totpCheck.secret && preset.fields.includes('totpSecret')) {
      warnings.push('未填写 2FA 密钥');
    }

    if (!REGION_REGEX.test(region)) {
      results.push(
        makeErrorLine(lineNumber, email, '地区码格式无效（仅支持字母/数字/_/-）', {
          region,
          recoveryEmail,
          note,
          detectedFormat: formatId,
          warnings,
        }),
      );
      continue;
    }

    if (recoveryEmail && (!EMAIL_REGEX.test(recoveryEmail) || recoveryEmail.length > 254)) {
      results.push(
        makeErrorLine(lineNumber, email, '辅助邮箱格式无效', {
          region,
          recoveryEmail,
          note,
          detectedFormat: formatId,
          warnings,
        }),
      );
      continue;
    }

    if (seenEmails.has(email)) {
      results.push({
        lineNumber,
        rawMasked: `${email}----••••••••----••••----${region || '-'}`,
        email,
        password,
        totpSecret: totpCheck.secret,
        region,
        recoveryEmail,
        note,
        detectedFormat: formatId,
        warnings,
        status: 'duplicate_in_input',
        errorMessage: '导入文本内存在重复邮箱',
      });
      continue;
    }

    seenEmails.add(email);
    results.push({
      lineNumber,
      rawMasked: `${email}----••••••••----••••----${region || '-'}`,
      email,
      password,
      totpSecret: totpCheck.secret,
      region,
      recoveryEmail,
      note,
      detectedFormat: formatId,
      warnings,
      status: 'valid',
    });
  }

  return results;
}
