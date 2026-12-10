'use client';

import { useEffect, useState } from 'react';
import { getAdminUsers, toggleBetaAccess, setUserTier, grantBrokerageAccess, expireGrantsNow, getFoundingSpots, type AdminTier, type GrantReport } from './actions';
import { Loader2, CheckCircle, XCircle, Search, Shield, User } from 'lucide-react';
import { format } from 'date-fns';

type UserData = {
    id: number;
    email: string;
    created_at: string;
    subscription_tier: string;
    role: string;
    beta_access: boolean;
    searches_today: string; // Counts return as string in pg
    counties_count: string;
};

export default function AdminPage() {
    const [users, setUsers] = useState<UserData[]>([]);
    const [loading, setLoading] = useState(true);
    const [toggling, setToggling] = useState<number | null>(null);
    const [spots, setSpots] = useState<{ used?: number; max?: number; remaining?: number; missing?: boolean; mismatch?: boolean } | null>(null);

    async function load() {
        const data = await getAdminUsers();
        setUsers(data as any);
        setLoading(false);
        getFoundingSpots().then(setSpots).catch(() => setSpots(null));
    }

    useEffect(() => {
        load();
    }, []);

    const handleToggle = async (id: number, current: boolean) => {
        setToggling(id);
        await toggleBetaAccess(id, !current);
        await load();
        setToggling(null);
    };

    const defaultEnd = () => { const d = new Date(Date.now() + 14 * 86_400_000); return d.toISOString().slice(0, 10); };
    const [gEmails, setGEmails] = useState('');
    const [gPlan, setGPlan] = useState('pro');
    const [gEnd, setGEnd] = useState(defaultEnd());
    const [gBrokerage, setGBrokerage] = useState('');
    const [gBusy, setGBusy] = useState(false);
    const [gReport, setGReport] = useState<GrantReport | null>(null);
    const [gSweep, setGSweep] = useState<string>('');

    const handleGrant = async () => {
        const n = gEmails.split(/[\s,;]+/).filter(Boolean).length;
        if (!window.confirm(`Give ${n} email(s) the ${gPlan.toUpperCase()} plan until ${gEnd}? Nothing is charged.`)) return;
        setGBusy(true);
        setGReport(await grantBrokerageAccess({ emails: gEmails, plan: gPlan, endDate: gEnd, brokerage: gBrokerage }));
        await load();
        setGBusy(false);
    };

    const handleSweep = async () => {
        const r = await expireGrantsNow();
        setGSweep(r.ok ? `${r.expired} expired grant(s) moved to free.` : 'Sweep failed.');
        await load();
    };

    const handleTierChange = async (id: number, tier: AdminTier) => {
        setToggling(id);
        await setUserTier(id, tier);
        await load();
        setToggling(null);
    };

    const TIERS: AdminTier[] = ['demo', 'scout', 'pro', 'local', 'regional', 'statewide', 'enterprise'];

    if (loading) return <div className="p-12 flex justify-center"><Loader2 className="animate-spin text-blue-500 w-8 h-8" /></div>;

    return (
        <div className="max-w-7xl mx-auto p-6">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 mb-6 shadow-2xl flex flex-wrap items-center gap-x-6 gap-y-1">
                <h2 className="text-white font-semibold">Founding spots</h2>
                {spots === null ? <span className="text-slate-500 text-sm">Loading...</span>
                    : spots.mismatch ? <span className="text-red-400 text-sm">The FOUNDING40 coupon in Stripe does not have the new terms (40% off, 6 months, limit 40), so the offer is hidden on the site. Fix it in Stripe (docs/founding-offer.md).</span>
                    : spots.missing ?<span className="text-amber-400 text-sm">The founding coupon is not set up in Stripe yet (see docs/founding-offer.md).</span>
                    : <span className="text-slate-200 text-sm"><b>{spots.used}</b> used of <b>{spots.max}</b> &middot; <b>{spots.remaining}</b> left</span>}
                <span className="text-slate-500 text-xs">Counts the FOUNDING40 coupon only; brokerage grants are not counted.</span>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 mb-6 shadow-2xl">
                <h2 className="text-white font-semibold text-lg">Brokerage access grants</h2>
                <p className="text-slate-400 text-sm mb-4">Paste agent emails, pick a plan and an end date. Agents who have already signed up get the plan free until that date, then drop to free automatically. Emails not found are listed so you can run it again later.</p>
                <div className="grid md:grid-cols-4 gap-3 mb-3">
                    <input value={gBrokerage} onChange={(e) => setGBrokerage(e.target.value)} placeholder="Brokerage name (for your records)" className="bg-slate-800 border border-slate-700 text-slate-200 text-sm rounded px-3 py-2" />
                    <select value={gPlan} onChange={(e) => setGPlan(e.target.value)} className="bg-slate-800 border border-slate-700 text-slate-200 text-sm rounded px-3 py-2">
                        <option value="pro">Pro</option>
                        <option value="scout">Scout</option>
                    </select>
                    <input type="date" value={gEnd} onChange={(e) => setGEnd(e.target.value)} className="bg-slate-800 border border-slate-700 text-slate-200 text-sm rounded px-3 py-2" />
                    <button onClick={handleGrant} disabled={gBusy || !gEmails.trim()} className="bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-sm font-semibold rounded px-3 py-2">
                        {gBusy ? 'Working...' : 'Grant access'}
                    </button>
                </div>
                <textarea value={gEmails} onChange={(e) => setGEmails(e.target.value)} rows={5} placeholder="agent1@example.com, agent2@example.com ... (one per line is fine)" className="w-full bg-slate-800 border border-slate-700 text-slate-200 text-sm rounded px-3 py-2" />
                {gReport && (
                    <div className="mt-4 text-sm text-slate-300">
                        {!gReport.ok ? <div className="text-red-400">{gReport.error}</div> : (
                            <>
                                <div className="mb-2">{gReport.brokerage ? gReport.brokerage + ': ' : ''}{gReport.results!.filter(r => r.outcome === 'granted').length} of {gReport.results!.length} granted {gReport.plan?.toUpperCase()} until {gReport.endsOn}.</div>
                                {(['not_found', 'skipped_paying', 'skipped_admin'] as const).map((k) => {
                                    const list = gReport.results!.filter(r => r.outcome === k).map(r => r.email);
                                    if (!list.length) return null;
                                    const label = k === 'not_found' ? 'Not signed up yet (run again after they join)' : k === 'skipped_paying' ? 'Already paying, left alone' : 'Admin accounts, left alone';
                                    return <div key={k} className="mb-2"><div className="text-slate-400">{label}:</div><div className="text-xs break-all">{list.join(', ')}</div></div>;
                                })}
                                {gReport.invalid && gReport.invalid.length > 0 && <div className="text-yellow-500 text-xs">Not valid emails: {gReport.invalid.join(', ')}</div>}
                            </>
                        )}
                    </div>
                )}
                <div className="mt-4 flex items-center gap-3 text-xs text-slate-500">
                    <button onClick={handleSweep} className="border border-slate-700 rounded px-3 py-1 text-slate-300 hover:bg-slate-800">Move expired grants to free now</button>
                    <span>{gSweep || 'Expired grants also drop to free automatically the next time that agent opens the app.'}</span>
                </div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-2xl">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-slate-950/50 text-slate-400 text-sm uppercase tracking-wider">
                                <th className="p-4 font-medium">User</th>
                                <th className="p-4 font-medium">Joined</th>
                                <th className="p-4 font-medium">Tier & Role</th>
                                <th className="p-4 font-medium text-center">Activity</th>
                                <th className="p-4 font-medium text-right">Beta Access</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800">
                            {users.map((user) => (
                                <tr key={user.id} className="hover:bg-slate-800/30 transition-colors">
                                    <td className="p-4">
                                        <div className="font-semibold text-white">{user.email}</div>
                                        <div className="text-xs text-slate-500">ID: {user.id}</div>
                                    </td>
                                    <td className="p-4 text-slate-400 text-sm">
                                        {format(new Date(user.created_at), 'MMM d, yyyy')}
                                    </td>
                                    <td className="p-4">
                                        <div className="flex items-center gap-2">
                                            <select
                                                value={TIERS.includes(user.subscription_tier as AdminTier) ? user.subscription_tier : 'demo'}
                                                onChange={(e) => handleTierChange(user.id, e.target.value as AdminTier)}
                                                disabled={toggling === user.id}
                                                className="bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold uppercase rounded px-2 py-1 focus:outline-none focus:border-blue-500"
                                            >
                                                {TIERS.map((t) => (
                                                    <option key={t} value={t}>{t}</option>
                                                ))}
                                            </select>
                                            {user.role === 'admin' && (
                                                <span className="flex items-center gap-1 text-xs text-yellow-500 font-bold border border-yellow-500/30 px-2 py-0.5 rounded-full bg-yellow-500/10">
                                                    <Shield className="w-3 h-3" /> Admin
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                    <td className="p-4 text-center">
                                         <div className="text-sm text-slate-300">
                                            {user.searches_today} <span className="text-slate-500">searches</span>
                                         </div>
                                         <div className="text-xs text-slate-500">
                                            {user.counties_count} counties
                                         </div>
                                    </td>
                                    <td className="p-4 text-right">
                                        <button 
                                            onClick={() => handleToggle(user.id, user.beta_access)}
                                            disabled={toggling === user.id}
                                            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                                                user.beta_access 
                                                    ? 'bg-green-500/20 text-green-400 hover:bg-green-500/30 border border-green-500/30' 
                                                    : 'bg-red-500/10 text-red-400 hover:bg-red-500/20 border border-slate-700'
                                            }`}
                                        >
                                            {toggling === user.id ? (
                                                <Loader2 className="w-4 h-4 animate-spin" />
                                            ) : user.beta_access ? (
                                                <><CheckCircle className="w-4 h-4" /> Approved</>
                                            ) : (
                                                <><XCircle className="w-4 h-4" /> Blocked</>
                                            )}
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
            
            <div className="mt-8 text-center text-slate-500 text-sm">
                Only users with "Approved" status or "Admin" role can access the dashboard.
            </div>
        </div>
    );
}
