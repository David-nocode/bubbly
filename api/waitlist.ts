import type { IncomingMessage, ServerResponse } from 'node:http';

export interface WaitlistWebhookPayload {
  name: string;
  email: string;
  phone: string;
  worthAmount: string;
  preferredFinish: string;
  exploredFeature: string;
}

export interface WaitlistApiResult {
  status: number;
  body: Record<string, unknown>;
}

const ALLOWED_FINISHES = new Set(['Red & Pink', 'Orange & Yellow']);

function sanitizeSheetCell(value: string): string {
  const cleaned = value.replace(/[\r\n]+/g, ' ').trim();
  if (/^[=+\-@\t]/.test(cleaned)) {
    return `'${cleaned}`;
  }
  return cleaned;
}

function cleanWebhookEnv(raw: string): string {
  return raw.trim().replace(/^["']|["']$/g, '').trim();
}

function isAllowedAppsScriptUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(cleanWebhookEnv(rawUrl));
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host !== 'script.google.com' && host !== 'script.googleusercontent.com') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function getWaitlistWebhookStatus(): WaitlistApiResult {
  const raw = cleanWebhookEnv(process.env.GOOGLE_SCRIPT_WEBHOOK_URL || '');
  const parsed = raw ? isAllowedAppsScriptUrl(raw) : null;
  return {
    status: 200,
    body: {
      ok: true,
      webhookConfigured: Boolean(raw),
      validAppsScriptUrl: Boolean(parsed),
      usesExecEndpoint: Boolean(parsed && parsed.pathname.endsWith('/exec')),
    },
  };
}

export async function submitWaitlistToWebhook(
  rawBody: unknown,
): Promise<WaitlistApiResult> {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { status: 400, body: { error: 'Invalid request payload.' } };
  }

  const input = rawBody as Record<string, unknown>;
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const email = typeof input.email === 'string' ? input.email.trim() : '';
  const phone = typeof input.phone === 'string' ? input.phone.trim() : '';
  const worthRaw =
    typeof input.worthAmount === 'string' ? input.worthAmount.trim() : '';
  const finishRaw =
    typeof input.preferredFinish === 'string'
      ? input.preferredFinish.trim()
      : 'Red & Pink';
  const featureRaw =
    typeof input.exploredFeature === 'string'
      ? input.exploredFeature.trim()
      : 'Hero Waitlist';

  if (name.length < 2 || name.length > 120) {
    return { status: 400, body: { error: 'Please enter your full name.' } };
  }

  if (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return {
      status: 400,
      body: { error: 'Please enter a valid email address.' },
    };
  }

  const normalizedPhone = phone.replace(/[\s\-()]/g, '');
  if (!/^(?:0[0-9]{9}|\+?233[0-9]{9})$/.test(normalizedPhone)) {
    return {
      status: 400,
      body: {
        error:
          'Please enter a valid Ghana phone number (e.g. 024 123 4567 or +233 24 123 4567).',
      },
    };
  }

  const numericWorth = Number(worthRaw.replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(numericWorth) || numericWorth < 250 || numericWorth > 400) {
    return {
      status: 400,
      body: { error: 'Please select an amount between GH₵250 and GH₵400.' },
    };
  }

  const webhookEnv = cleanWebhookEnv(process.env.GOOGLE_SCRIPT_WEBHOOK_URL || '');
  if (!webhookEnv) {
    return {
      status: 503,
      body: {
        error: 'Google Apps Script webhook URL is not configured on the server.',
        code: 'WEBHOOK_NOT_CONFIGURED',
      },
    };
  }

  const targetUrl = isAllowedAppsScriptUrl(webhookEnv);
  if (!targetUrl) {
    return {
      status: 500,
      body: {
        error:
          'Configured GOOGLE_SCRIPT_WEBHOOK_URL must be an https://script.google.com URL.',
      },
    };
  }

  if (targetUrl.pathname.endsWith('/dev')) {
    return {
      status: 500,
      body: {
        error:
          'Use the deployed Web App /exec URL in GOOGLE_SCRIPT_WEBHOOK_URL, not the /dev test URL.',
      },
    };
  }

  const payload = {
    submittedAt: new Date().toISOString(),
    name: sanitizeSheetCell(name),
    email: sanitizeSheetCell(email),
    phone: sanitizeSheetCell(phone),
    worthAmount: `GH₵${Math.round(numericWorth)}`,
    preferredFinish: ALLOWED_FINISHES.has(finishRaw) ? finishRaw : 'Red & Pink',
    exploredFeature: sanitizeSheetCell(featureRaw.slice(0, 100) || 'Hero Waitlist'),
  };

  try {
    const upstreamRes = await fetch(targetUrl.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
      redirect: 'follow',
      signal: AbortSignal.timeout(10000),
    });

    const upstreamText = await upstreamRes.text();

    if (!upstreamRes.ok) {
      return {
        status: 502,
        body: {
          error: `Google Sheet webhook returned status ${upstreamRes.status}.`,
        },
      };
    }

    // Apps Script returns HTML (sign-in or exception page) when access isn't "Anyone" or doPost throws
    const trimmed = upstreamText.trim();
    if (trimmed.startsWith('<') || upstreamRes.url.includes('accounts.google.com')) {
      const needsSignIn =
        upstreamRes.url.includes('accounts.google.com') ||
        /ServiceLogin|signin/i.test(trimmed);
      const isActiveSheetNull =
        /Cannot read propert(y|ies) of null/i.test(trimmed) ||
        /getSheets/i.test(trimmed);

      return {
        status: 502,
        body: {
          error: needsSignIn
            ? 'Apps Script requires sign-in. Set "Who has access" to "Anyone" and deploy a new version.'
            : isActiveSheetNull
              ? 'Apps Script could not find the active sheet. Open it from inside your Google Sheet (Extensions → Apps Script) and redeploy.'
              : 'Google Apps Script returned an error page. Check Executions in Apps Script and deploy a new version.',
        },
      };
    }

    try {
      const parsed = JSON.parse(trimmed) as { ok?: boolean; error?: string };
      if (!parsed.ok) {
        return {
          status: 502,
          body: {
            error:
              typeof parsed.error === 'string' && parsed.error.trim()
                ? parsed.error.trim().slice(0, 180)
                : 'Google Apps Script rejected the entry.',
          },
        };
      }
    } catch {
      return {
        status: 502,
        body: {
          error:
            'Unexpected response from Google Apps Script. Make sure doPost returns JSON { ok: true }.',
        },
      };
    }

    return {
      status: 200,
      body: { ok: true },
    };
  } catch {
    return {
      status: 502,
      body: { error: 'Could not reach the Google Sheet webhook.' },
    };
  }
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > 32 * 1024) {
      throw new Error('Payload too large');
    }
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return null;
  return JSON.parse(text);
}

type VercelLikeReq = IncomingMessage & { body?: unknown };
type VercelLikeRes = ServerResponse;

export default async function handler(
  req: VercelLikeReq,
  res: VercelLikeRes,
): Promise<void> {
  if (req.method === 'GET') {
    const statusResult = getWaitlistWebhookStatus();
    res.statusCode = statusResult.status;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(statusResult.body));
    return;
  }

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  let body = req.body;
  if (body === undefined) {
    try {
      body = await readJsonBody(req);
    } catch {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Invalid JSON request body.' }));
      return;
    }
  } else if (Buffer.isBuffer(body)) {
    try {
      body = JSON.parse(body.toString('utf8'));
    } catch {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Invalid JSON request body.' }));
      return;
    }
  } else if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Invalid JSON request body.' }));
      return;
    }
  }

  const result = await submitWaitlistToWebhook(body);
  res.statusCode = result.status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(result.body));
}
