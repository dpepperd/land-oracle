// Checks that the site chatbot and the AI Analyst both carry the support phone number, and that the chatbot's
// keyword fallback gives it for "how do I reach you" questions without confusing it with skip tracing. Usage:
//   npx tsx scripts/ai/test-support-contact.ts
import { SYSTEM_PROMPT, FACTS, SUPPORT_EMAIL, SUPPORT_PHONE, fallbackAnswer } from '../../lib/chat-knowledge';
import { systemPrompt } from '../../lib/ai/prompt';
import assert from 'node:assert';

const out: string[] = [];
const t = (name: string, fn: () => void) => { try { fn(); out.push(`PASS  ${name}`); } catch (e: any) { out.push(`FAIL  ${name}  ${e.message}`); } };

t('phone constant is the number on the site pages', () => assert.strictEqual(SUPPORT_PHONE, '(904) 413-8556'));
t('chatbot facts include the phone and email', () => { assert.ok(FACTS.includes(SUPPORT_PHONE)); assert.ok(FACTS.includes(SUPPORT_EMAIL)); });
t('chatbot system prompt includes the phone', () => assert.ok(SYSTEM_PROMPT.includes(SUPPORT_PHONE)));
t('chatbot is told not to promise hours or live answers', () => assert.ok(/office hours/.test(FACTS) && /voicemail/.test(FACTS)));
t('analyst prompt includes the phone and email', () => { const p = systemPrompt(new Date('2026-12-10')); assert.ok(p.includes(SUPPORT_PHONE)); assert.ok(p.includes(SUPPORT_EMAIL)); });
t('analyst prompt keeps its fairness and citation rules', () => { const p = systemPrompt(new Date('2026-12-10')); assert.ok(/SCOPE AND FAIRNESS/.test(p) && /parcel:PARCEL_KEY/.test(p) && /Verify before transacting/.test(p)); });
t('analyst prompt keeps the date as the last line', () => assert.ok(/Today's date: 2026-12-10\.$/.test(systemPrompt(new Date('2026-12-10')))));
for (const q of ['what is your phone number?', 'Can I call you?', 'how do I contact you', 'is there phone support', 'I want to talk to someone']) {
  t(`fallback gives the phone for: "${q}"`, () => { const a = fallbackAnswer(q); assert.ok(a.includes(SUPPORT_PHONE) && a.includes(SUPPORT_EMAIL), a); assert.ok(!/skip trac/i.test(a), a); });
}
t('fallback still treats owner phone numbers as skip tracing', () => assert.ok(/skip trac/i.test(fallbackAnswer('can I get owner phone numbers?'))));
t('fallback default answer offers the phone too', () => assert.ok(fallbackAnswer('hello there').includes(SUPPORT_PHONE)));
t('fallback still answers pricing', () => assert.ok(/\$/.test(fallbackAnswer('how much is pro'))));

console.log(out.join('\n'));
const fails = out.filter((l) => l.startsWith('FAIL')).length;
console.log(`\n${out.length - fails} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
