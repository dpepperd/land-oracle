'use client';

// In-portal AI analysis assistant (Claude via /api/assistant). Streams NDJSON events; shows parcel citations as chips.
// Shown only when GET /api/assistant says enabled (admins now; Pro/Statewide once AI_ASSISTANT_ENABLED=true).
// Events in: window 'landoracle:open-assistant' { prefill?: string }
// Bigger view: the expand button widens the panel. Pop-out: opens /assistant-window (a standalone copy of this panel, shown with the
// "standalone" prop) in its own browser window; the chat is handed over through localStorage, and "show on map" is relayed back to the
// dashboard window through a BroadcastChannel.
import { Fragment, useEffect, useRef, useState } from 'react';
import { citedParcelKeys } from '@/lib/ai/cited';
import { useAuth } from '@clerk/nextjs';
import { usePathname, useRouter } from 'next/navigation';
import { X, Send, Bot, User, Loader2, Search, MapPin, Sparkles, Maximize2, Minimize2, ExternalLink } from 'lucide-react';
import { readAssistantStream } from '@/lib/ai/clientStream';

const HANDOFF_KEY = 'lo:ai-handoff';
const CHANNEL = 'lo-assistant';
const EXPANDED_KEY = 'lo:ai-expanded';

interface ToolChip { id: string; name: string; done: boolean; ok?: boolean; summary?: string }
interface Msg { id: string; role: 'user' | 'assistant'; text: string; tools?: ToolChip[]; error?: boolean; cost?: number | null }

const SLOW_MESSAGE = 'That question took longer than expected, so I stopped. Try a narrower question (one county, a tighter acreage or value range) and ask again.';
const TOOL_LABEL: Record<string, string> = {
  find_place: 'Looking up the place', search_parcels: 'Searching parcels', get_parcel: 'Reading parcel', get_comps: 'Finding comparable sales', get_parcel_context: 'Checking flood and highways',
};

/** Hand parcels to the dashboard (list + map). If the user is elsewhere, open the dashboard and pass them via sessionStorage. */
function showOnDashboard(keys: string[], pathname: string, push: (url: string) => void, select?: string) {
  const uniq = [...new Set(keys)].slice(0, 50);
  if (!uniq.length) return;
  if (!pathname.startsWith('/dashboard')) {
    try { sessionStorage.setItem('lo:ai-parcels', JSON.stringify({ keys: uniq, select })); } catch { /* ignore */ }
    push('/dashboard');
    return;
  }
  window.dispatchEvent(new CustomEvent('landoracle:show-parcels', { detail: { keys: uniq, select } }));
}

function Inline({ text, known, onShow }: { text: string; known: Set<string>; onShow: (k: string) => void }) {
  // [label](parcel:KEY) | [label](https://...) | **bold** | `code` | bare parcel_key seen in tool results
  const out: React.ReactNode[] = [];
  const re = /\[([^\]]+)\]\((parcel:[^)\s]+|https?:\/\/[^)\s]+)\)|\*\*([^*]+)\*\*|`([^`]+)`|\b([A-Z]{2}-\d{2,3}-[A-Z0-9][A-Z0-9\-+*()_<>]*[A-Z0-9])\b/g;
  let last = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m![1] && m![2]?.startsWith('parcel:')) {
      const key = decodeURIComponent(m[2].slice(7));
      out.push(<button key={i++} onClick={() => onShow(key)} className="inline-flex items-center gap-0.5 text-blue-300 hover:text-blue-200 font-mono text-[12px] bg-blue-950/60 px-1 rounded" title="Show on map"><MapPin size={11} />{m[1]}</button>);
    } else if (m[1] && m[2]) {
      out.push(<a key={i++} href={m[2]} target="_blank" rel="noopener noreferrer" className="text-blue-400 underline">{m[1]}</a>);
    } else if (m[3]) out.push(<strong key={i++} className="font-semibold text-white">{m[3]}</strong>);
    else if (m[4]) out.push(<code key={i++} className="bg-slate-900 px-1 rounded text-[12px]">{m[4]}</code>);
    else if (m[5]) {
      const bare = m[5];
      if (known.has(bare)) out.push(<button key={i++} onClick={() => onShow(bare)} className="inline-flex items-center gap-0.5 text-blue-300 hover:text-blue-200 font-mono text-[12px] bg-blue-950/60 px-1 rounded" title="Show on map"><MapPin size={11} />{m[5]}</button>);
      else out.push(m[5]);
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out.map((n, k) => <Fragment key={k}>{n}</Fragment>)}</>;
}

function Markdown({ text, known, onShow }: { text: string; known: Set<string>; onShow: (k: string) => void }) {
  const lines = text.split('\n');
  const blocks: React.ReactNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*\|.*\|\s*$/.test(l)) {
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        if (!/^\s*\|[\s:\-|]+\|\s*$/.test(lines[i])) rows.push(lines[i].trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
        i++;
      }
      i--;
      blocks.push(
        <div key={i} className="overflow-x-auto my-2"><table className="text-[12px] border-collapse">
          <thead><tr>{rows[0]?.map((c, j) => <th key={j} className="border border-slate-700 px-2 py-1 text-left bg-slate-900"><Inline text={c} known={known} onShow={onShow} /></th>)}</tr></thead>
          <tbody>{rows.slice(1).map((r, a) => <tr key={a}>{r.map((c, j) => <td key={j} className="border border-slate-700 px-2 py-1"><Inline text={c} known={known} onShow={onShow} /></td>)}</tr>)}</tbody>
        </table></div>);
    } else if (/^\s*[-*]\s+/.test(l)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*[-*]\s+/, '')); i++; }
      i--;
      blocks.push(<ul key={i} className="list-disc pl-5 my-1 space-y-0.5">{items.map((t, j) => <li key={j}><Inline text={t} known={known} onShow={onShow} /></li>)}</ul>);
    } else if (/^\s*\d+\.\s+/.test(l)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*\d+\.\s+/, '')); i++; }
      i--;
      blocks.push(<ol key={i} className="list-decimal pl-5 my-1 space-y-0.5">{items.map((t, j) => <li key={j}><Inline text={t} known={known} onShow={onShow} /></li>)}</ol>);
    } else if (/^#{1,4}\s+/.test(l)) {
      blocks.push(<p key={i} className="font-semibold text-white mt-2"><Inline text={l.replace(/^#{1,4}\s+/, '')} known={known} onShow={onShow} /></p>);
    } else if (l.trim() === '') {
      blocks.push(<div key={i} className="h-1.5" />);
    } else {
      blocks.push(<p key={i}><Inline text={l} known={known} onShow={onShow} /></p>);
    }
  }
  return <div className="space-y-0.5">{blocks}</div>;
}

export default function AssistantPanel({ standalone = false }: { standalone?: boolean }) {
  const { isSignedIn } = useAuth();
  const router = useRouter();
  const pathname = usePathname() || '/';
  const [enabled, setEnabled] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([
    { id: 'hello', role: 'assistant', text: "I'm the Land Oracle analyst. Ask about parcels in your counties, for example: absentee-owned vacant land over 5 acres, comparable sales near a parcel, or flood exposure. I only use property facts." },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [known, setKnown] = useState<Set<string>>(new Set());
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const ackRef = useRef(false);

  // The dashboard's state picker (the Analyst only knows Florida for now)
  const [mapState, setMapState] = useState('FL');
  useEffect(() => {
    try { setMapState(sessionStorage.getItem('lo:search-state') || 'FL'); } catch { /* ignore */ }
    const h = (e: Event) => setMapState(String((e as CustomEvent).detail ?? 'FL'));
    window.addEventListener('landoracle:search-state', h);
    return () => window.removeEventListener('landoracle:search-state', h);
  }, []);

  // Remember the bigger/smaller choice
  useEffect(() => { try { setExpanded(localStorage.getItem(EXPANDED_KEY) === '1'); } catch { /* ignore */ } }, []);
  const toggleExpanded = () => setExpanded((v) => { const n = !v; try { localStorage.setItem(EXPANDED_KEY, n ? '1' : '0'); } catch { /* ignore */ } return n; });

  // Standalone window: pick up the chat handed over by the dashboard window
  useEffect(() => {
    if (!standalone) return;
    try {
      const raw = localStorage.getItem(HANDOFF_KEY);
      if (!raw) return;
      localStorage.removeItem(HANDOFF_KEY);
      const h = JSON.parse(raw);
      if (Date.now() - (h.t || 0) > 120_000) return;
      if (Array.isArray(h.messages) && h.messages.length) setMessages(h.messages.filter((m: Msg) => !m.error || m.text));
      if (Array.isArray(h.known)) setKnown(new Set(h.known));
      if (Array.isArray(h.lastKeys)) lastKeysInit.current = h.lastKeys;
    } catch { /* ignore */ }
  }, [standalone]);

  // Cross-window relay: the popup asks the dashboard window to show parcels; the dashboard window answers with an ack
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(CHANNEL); channelRef.current = ch;
    ch.onmessage = (ev) => {
      const d = ev.data || {};
      if (standalone) { if (d.type === 'ack') ackRef.current = true; return; }
      if (d.type === 'show' && Array.isArray(d.keys)) { ch.postMessage({ type: 'ack' }); showOnDashboard(d.keys, pathname, router.push, d.select); }
    };
    return () => { ch.close(); channelRef.current = null; };
  }, [standalone, pathname, router]);

  // In the popup, "show on map" is sent to the dashboard window instead of navigating this one
  const showKeys = (keys: string[], select?: string) => {
    if (!standalone) { showOnDashboard(keys, pathname, router.push, select); return; }
    ackRef.current = false;
    channelRef.current?.postMessage({ type: 'show', keys, select });
    setTimeout(() => { if (!ackRef.current) setNotice('Open the dashboard window to see these parcels on the map.'); else setNotice(null); }, 700);
  };

  const popOut = () => {
    try { localStorage.setItem(HANDOFF_KEY, JSON.stringify({ t: Date.now(), messages: messages.filter((m) => !m.error || m.text), known: [...known], lastKeys: lastKeys.current })); } catch { /* ignore */ }
    const w = window.open('/assistant-window', 'lo-ai-analyst', 'popup=yes,width=1000,height=900');
    if (!w) { setNotice('Your browser blocked the pop-up. Allow pop-ups for landoracle.ai and try again.'); return; }
    setNotice(null); setIsOpen(false); w.focus();
  };

  useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight }); }, [messages, isOpen]);

  useEffect(() => {
    const open = (e: Event) => {
      const prefill = (e as CustomEvent<{ prefill?: string }>).detail?.prefill;
      setIsOpen(true);
      if (prefill) { setInput(prefill); setTimeout(() => inputRef.current?.focus(), 50); }
    };
    window.addEventListener('landoracle:open-assistant', open);
    return () => window.removeEventListener('landoracle:open-assistant', open);
  }, []);

  const lastKeysInit = useRef<string[] | null>(null);
  const lastKeys = useRef<string[]>([]);
  if (lastKeysInit.current) { lastKeys.current = lastKeysInit.current; lastKeysInit.current = null; }
  // Chip click: keep the whole latest result set on the map and highlight the clicked parcel.
  const onShow = (k: string) => showKeys([k, ...lastKeys.current], k);

  useEffect(() => {
    if (!isSignedIn) { setEnabled(false); return; }
    fetch('/api/assistant').then((r) => r.json()).then((j) => setEnabled(!!j.enabled)).catch(() => setEnabled(false));
  }, [isSignedIn]);

  const send = async () => {
    const text = input.trim();
    if (!text || busy) return;
    setInput('');
    const history = [...messages.filter((m) => m.id !== 'hello' && !m.error), { id: crypto.randomUUID(), role: 'user' as const, text }];
    const aId = crypto.randomUUID();
    setMessages([...messages, history[history.length - 1], { id: aId, role: 'assistant', text: '', tools: [] }]);
    setBusy(true);
    const ac = new AbortController(); abortRef.current = ac;
    const patch = (fn: (m: Msg) => Msg) => setMessages((prev) => prev.map((m) => (m.id === aId ? fn(m) : m)));
    try {
      const res = await fetch('/api/assistant', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ac.signal,
        body: JSON.stringify({ messages: history.slice(-30).map((m) => ({ role: m.role, content: m.text.slice(0, 6000) })) }),
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        patch((m) => ({ ...m, error: true, text: j.message || (res.status === 401 ? 'Please sign in to use the assistant.' : 'The assistant is unavailable right now.') }));
        return;
      }
      let answerText = ''; let searchKeys: string[] = [];
      const { finished, stalled } = await readAssistantStream(res.body.getReader(), (ev: any) => {
        if (ev.type === 'text') { answerText += ev.delta; patch((m) => ({ ...m, text: m.text + ev.delta })); }
        else if (ev.type === 'tool_use') patch((m) => ({ ...m, tools: [...(m.tools ?? []), { id: ev.id, name: ev.name, done: false }] }));
        else if (ev.type === 'tool_result') {
          patch((m) => ({ ...m, tools: (m.tools ?? []).map((t) => (t.id === ev.id ? { ...t, done: true, ok: ev.ok, summary: ev.summary } : t)) }));
          if (ev.keys?.length) setKnown((prev) => new Set([...prev, ...ev.keys]));
          if (ev.ok && ev.keys?.length && (ev.name === 'search_parcels' || ev.name === 'get_comps')) { searchKeys = ev.keys; lastKeys.current = ev.keys; }
        } else if (ev.type === 'cost') patch((m) => ({ ...m, cost: ev.usd }));
        else if (ev.type === 'notice') patch((m) => ({ ...m, text: m.text + `\n\n_${ev.message}_` }));
        else if (ev.type === 'error') patch((m) => ({ ...m, error: true, text: (m.text ? m.text + '\n\n' : '') + ev.message }));
      }, { abort: () => ac.abort() }); // the helper (lib/ai/clientStream.ts, tested) gives up if the server goes quiet for 100 s
      // Map: show only the parcels the answer cites. If it cites none (a summary answer), show what the search found.
      const cited = citedParcelKeys(answerText);
      const toShow = cited.length ? cited : searchKeys;
      if (toShow.length) { lastKeys.current = toShow; showKeys(toShow); }
      // Quiet for too long, or the stream closed without the server's final event (e.g. the platform's time limit): say so instead of leaving a half answer.
      if (stalled || (!finished && !ac.signal.aborted)) patch((m) => ({ ...m, error: true, text: (m.text ? m.text + '\n\n' : '') + SLOW_MESSAGE }));
    } catch (e: any) {
      if (e?.name !== 'AbortError') patch((m) => ({ ...m, error: true, text: m.text || 'Connection problem. Please try again.' }));
    } finally { setBusy(false); abortRef.current = null; }
  };

  if (!isSignedIn || !enabled) return null;
  if (!standalone && pathname.startsWith('/assistant-window')) return null; // the pop-out page renders its own copy

  const boxClass = standalone
    ? 'fixed inset-0 z-[10000] font-sans'
    : `fixed bottom-40 right-6 z-[9998] ${expanded ? 'w-[94vw] sm:w-[min(900px,72vw)] h-[calc(100vh-11rem)]' : 'w-[92vw] sm:w-[440px] h-[600px] max-h-[72vh]'} transition-all duration-300 origin-bottom-right font-sans ${isOpen ? 'opacity-100 scale-100 translate-y-0' : 'opacity-0 scale-95 translate-y-8 pointer-events-none'}`;

  return (
    <>
      {!standalone && <button onClick={() => setIsOpen((o) => !o)} aria-label="Toggle AI analyst"
        className={`fixed bottom-24 right-6 z-[9999] flex items-center gap-2 px-4 py-3 rounded-full shadow-lg transition-all duration-300 hover:scale-105 text-white text-sm font-medium ${isOpen ? 'bg-red-500 hover:bg-red-600' : 'bg-emerald-600 hover:bg-emerald-700'}`}>
        {isOpen ? <X size={18} /> : <Sparkles size={18} />}
        {isOpen ? 'Close' : 'AI Analyst'}
      </button>}
      <div className={boxClass}>
        <div className={`flex flex-col h-full w-full bg-slate-950/95 backdrop-blur-md border border-slate-800 shadow-2xl overflow-hidden ${standalone ? '' : 'rounded-2xl'}`}>
          <div className="p-4 border-b border-slate-800 bg-slate-900/50 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-blue-600/20 rounded-lg"><Bot className="w-5 h-5 text-blue-400" /></div>
              <div><h3 className="text-white font-semibold text-sm">AI Analyst</h3><p className="text-xs text-slate-400">Parcel research assistant</p></div>
            </div>
            <div className="flex items-center gap-3">
              {!standalone && <button onClick={toggleExpanded} title={expanded ? 'Make smaller' : 'Make bigger'} aria-label={expanded ? 'Make smaller' : 'Make bigger'} className="text-slate-400 hover:text-white hidden sm:block">{expanded ? <Minimize2 size={18} /> : <Maximize2 size={18} />}</button>}
              {!standalone && <button onClick={popOut} title="Open in its own window" aria-label="Open in its own window" className="text-slate-400 hover:text-white hidden sm:block"><ExternalLink size={18} /></button>}
              <button onClick={() => (standalone ? window.close() : setIsOpen(false))} title="Close" className="text-slate-400 hover:text-white"><X size={20} /></button>
            </div>
          </div>
          {(mapState === 'TX' || mapState === 'NC' || mapState === 'HI') && (
            <div className="px-4 py-2 bg-amber-500/15 border-b border-amber-500/30 text-amber-200 text-xs">AI Analyst: Florida only for now. You are viewing {mapState === 'TX' ? 'Texas' : mapState === 'HI' ? 'Hawaii' : 'North Carolina'}; the Analyst answers questions about Florida parcels.</div>
          )}
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.map((m) => (
              <div key={m.id} className={`flex gap-3 ${m.role === 'user' ? 'flex-row-reverse' : ''}`}>
                <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${m.role === 'user' ? 'bg-blue-600' : 'bg-slate-800'}`}>
                  {m.role === 'user' ? <User size={14} className="text-white/90" /> : <Bot size={14} className="text-blue-400" />}
                </div>
                <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${m.role === 'user' ? 'bg-blue-600 text-white rounded-tr-sm whitespace-pre-wrap' : `bg-slate-800 border ${m.error ? 'border-amber-600/60' : 'border-slate-700'} text-slate-200 rounded-tl-sm`}`}>
                  {m.tools?.map((t) => (
                    <div key={t.id} className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-1">
                      {t.done ? <Search size={11} className={t.ok ? 'text-green-400' : 'text-amber-400'} /> : <Loader2 size={11} className="animate-spin" />}
                      <span>{TOOL_LABEL[t.name] ?? t.name}{t.done && t.summary ? `: ${t.summary}` : '...'}</span>
                    </div>
                  ))}
                  {m.role === 'assistant' && m.cost !== undefined && m.cost !== null && <div className="text-[10px] text-slate-500 mb-1">Admin: this answer cost about ${m.cost.toFixed(3)} ({m.tools?.length ?? 0} tool calls)</div>}
                  {m.role === 'user' ? m.text : m.text ? <Markdown text={m.text} known={known} onShow={onShow} /> : busy && !m.tools?.length ? <Loader2 size={14} className="animate-spin text-slate-400" /> : null}
                </div>
              </div>
            ))}
          </div>
          {notice && <div className="px-4 py-2 text-xs text-amber-300 bg-amber-950/40 border-t border-amber-900/50">{notice}</div>}
          <form onSubmit={(e) => { e.preventDefault(); void send(); }} className="p-3 border-t border-slate-800 bg-slate-900/50">
            <div className="relative">
              <textarea ref={inputRef} rows={2} value={input} onChange={(e) => setInput(e.target.value)} disabled={busy}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }}
                placeholder="Ask about parcels, comps, flood..."
                className="w-full resize-none bg-slate-800 border border-slate-700 focus:border-blue-500/50 rounded-xl pl-4 pr-12 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500/50" />
              <button type="submit" disabled={!input.trim() || busy}
                className="absolute right-2 bottom-2.5 p-2 bg-blue-600 hover:bg-blue-500 disabled:bg-slate-700 disabled:cursor-not-allowed rounded-lg text-white">
                {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
              </button>
            </div>
            <p className="mt-1.5 text-[10px] text-slate-500">AI can make mistakes. Verify property facts with the county before transacting.</p>
          </form>
        </div>
      </div>
    </>
  );
}
