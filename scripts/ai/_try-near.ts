import path from 'path';
import dotenv from 'dotenv';
dotenv.config({ path: path.join(__dirname, '..', '..', '.env.local'), quiet: true } as any);
(async () => {
  const Anthropic = (await import('@anthropic-ai/sdk')).default;
  const { default: pool } = await import('../../lib/db');
  const { runAssistant } = await import('../../lib/ai/run');
  const { costUsd, emptyTotals } = await import('../../lib/ai/pricing');
  const admin = (await pool.query("select clerk_id from users where role='admin' and clerk_id is not null limit 1")).rows[0];
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const model = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';
  const q = process.argv.slice(2).join(' ');
  const totals = emptyTotals();
  let answer = '';
  await runAssistant({ client, userId: admin.clerk_id, messages: [{ role: 'user', content: q }], model, effort: 'low', totals }, (e: any) => {
    if (e.type === 'tool_use') console.log('TOOL', e.name, JSON.stringify(e.input ?? e.args ?? '').slice(0, 260));
    else if (e.type === 'tool_result') console.log('  ->', String(e.summary ?? '').slice(0, 120));
    else if (e.type === 'text') answer += e.delta;
    else if (e.type === 'error') console.log('ERROR', e.message);
  });
  console.log('\n' + answer + '\n\ncost $' + (costUsd(model, totals) ?? 0).toFixed(3));
  await pool.end();
  process.exit(0);
})();
