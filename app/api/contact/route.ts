import { NextResponse } from 'next/server';

// Public contact form. Forwards the message to an n8n workflow (which posts it to Slack).
// Needs N8N_CONTACT_WEBHOOK_URL; without it we answer 503 and the page falls back to a mailto link.
export const dynamic = 'force-dynamic';

const hits = new Map<string, number[]>(); // best-effort per-instance rate limit: 5 messages per 10 minutes per IP
const WINDOW_MS = 10 * 60 * 1000;
const MAX_HITS = 5;

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: Request) {
  const url = process.env.N8N_CONTACT_WEBHOOK_URL;
  if (!url) return NextResponse.json({ error: 'Contact form is not configured' }, { status: 503 });

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }); }

  // Honeypot: real visitors never fill this hidden field. Pretend success so bots move on.
  if (clean(body.website, 200)) return NextResponse.json({ ok: true });

  const name = `${clean(body.firstName, 80)} ${clean(body.lastName, 80)}`.trim();
  const email = clean(body.email, 200);
  const message = clean(body.message, 4000);
  if (!name || !EMAIL_RE.test(email) || message.length < 3) {
    return NextResponse.json({ error: 'Please fill in your name, a valid email and a message.' }, { status: 400 });
  }

  const ip = (req.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim();
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_HITS) return NextResponse.json({ error: 'Too many messages. Please try again later.' }, { status: 429 });
  recent.push(now);
  hits.set(ip, recent);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, message, source: clean(body.source, 60) || 'contact page' }),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`n8n responded ${res.status}`);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error('[contact] forward failed:', (e as Error).message);
    return NextResponse.json({ error: 'Could not send your message' }, { status: 502 });
  }
}
