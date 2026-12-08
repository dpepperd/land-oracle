import type { Metadata } from "next";
import Header from "@/components/dashboard/Header";
import Footer from "@/components/Footer";
import { Search, MapPin, Sparkles, Download, Users, CheckCircle2 } from "lucide-react";

export const metadata: Metadata = {
  title: "For Brokerages | LandOracle.ai",
  description:
    "Give your agents Florida parcel research: owner and mailing details, sales history and an AI analyst. Start with a free 14-day pilot for 25 to 50 agents.",
};

const PILOT_MAIL =
  "mailto:support@landoracle.ai?subject=Brokerage%20pilot&body=Brokerage%20name%3A%0AYour%20name%20and%20role%3A%0APhone%3A%0AApproximate%20number%20of%20agents%3A";

const gets = [
  { icon: Search, title: "Search any Florida county", text: "Filter by land use, acreage, value and owner type, including out-of-state owners." },
  { icon: MapPin, title: "Owner details on the map", text: "Owner name, mailing address and sales history where the county records it, with flood zone." },
  { icon: Sparkles, title: "AI Analyst", text: "Ask in plain English, such as \"vacant land over 5 acres in Clay with an out-of-state owner,\" and see the matches on the map." },
  { icon: Download, title: "Leads and CSV export", text: "Mark leads, then export only those, or the whole search." },
];

const steps = [
  ["Before day 1", "We agree the counties, the 25 to 50 agents, and how we will measure the pilot in a one-page letter."],
  ["Day 1", "We create the accounts and give your agents a 20-minute walkthrough."],
  ["Day 7", "A short check-in on what is working and what is missing."],
  ["Day 14", "We review the results together. You decide whether to continue, extend or stop."],
];

export default function BrokeragesPage() {
  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <Header />

      <main className="flex-1">
        <section className="bg-slate-900 text-white py-20">
          <div className="max-w-4xl mx-auto px-6 text-center">
            <p className="text-sm font-semibold uppercase tracking-widest text-blue-300 mb-4">For brokerages</p>
            <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight mb-6">
              Florida parcel research for your agents
            </h1>
            <p className="text-xl text-slate-300 max-w-2xl mx-auto leading-relaxed">
              Land, acreage and investor deals start with finding the right owner. Land Oracle puts the county records, the map and an AI analyst in one place. Try it with your agents, free, for 14 days.
            </p>
            <div className="mt-10 flex flex-col sm:flex-row gap-4 justify-center">
              <a
                href={PILOT_MAIL}
                className="inline-flex items-center justify-center px-8 py-4 text-base font-bold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors"
              >
                Ask about a free pilot
              </a>
              <a
                href="tel:+19042107697"
                className="inline-flex items-center justify-center px-8 py-4 text-base font-bold text-white border border-slate-600 rounded-lg hover:bg-slate-800 transition-colors"
              >
                Call (904) 210-7697
              </a>
            </div>
          </div>
        </section>

        <section className="py-16 max-w-5xl mx-auto px-6">
          <h2 className="text-3xl font-bold text-theme-primary mb-8 text-center">What your agents get</h2>
          <div className="grid md:grid-cols-2 gap-6">
            {gets.map((g) => (
              <div key={g.title} className="bg-theme-card p-6 rounded-xl border border-theme shadow-sm">
                <div className="flex items-center gap-3 mb-3">
                  <div className="p-2 bg-blue-100 dark:bg-blue-900/30 rounded-lg text-blue-600 dark:text-blue-400">
                    <g.icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-semibold text-theme-primary">{g.title}</h3>
                </div>
                <p className="text-theme-secondary text-sm leading-relaxed">{g.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="py-16 bg-slate-50 dark:bg-slate-900/40">
          <div className="max-w-4xl mx-auto px-6">
            <h2 className="text-3xl font-bold text-theme-primary mb-2 text-center">The 14-day pilot</h2>
            <p className="text-theme-secondary text-center mb-10">
              Free for 25 to 50 of your agents. No cost, no card, no commitment.
            </p>
            <ol className="space-y-4">
              {steps.map(([when, what]) => (
                <li key={when} className="flex gap-4 bg-theme-card p-5 rounded-xl border border-theme">
                  <CheckCircle2 className="w-6 h-6 text-blue-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-theme-primary">{when}</p>
                    <p className="text-theme-secondary text-sm">{what}</p>
                  </div>
                </li>
              ))}
            </ol>
            <p className="text-theme-secondary text-sm mt-8">
              We run only a few pilots at a time. All we ask is one person at your brokerage to coordinate, one email to the chosen agents, and 20 minutes at the start and at day 14.
            </p>
          </div>
        </section>

        <section className="py-16 max-w-4xl mx-auto px-6">
          <div className="flex items-start gap-4">
            <Users className="w-8 h-8 text-blue-600 shrink-0" />
            <div>
              <h2 className="text-2xl font-bold text-theme-primary mb-3">Good to know</h2>
              <ul className="list-disc pl-5 space-y-2 text-theme-secondary text-sm leading-relaxed">
                <li>Data comes from Florida public records and county property appraiser files. Agents should verify any parcel before acting on it.</li>
                <li>Phone and email lookups (skip tracing) and postcard mailing are planned, not available yet.</li>
                <li>After the pilot, a per-agent monthly rate is agreed in writing before you start, so nothing is a surprise on day 15.</li>
              </ul>
              <a
                href={PILOT_MAIL}
                className="inline-flex mt-6 items-center justify-center px-6 py-3 text-sm font-bold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors"
              >
                Email us about a pilot
              </a>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
