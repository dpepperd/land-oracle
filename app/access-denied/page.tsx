import Link from 'next/link';

export default function AccessDenied() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-950 text-white p-4 text-center">
      <div className="max-w-md space-y-6">
        <h1 className="text-4xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-purple-400">
          Choose a plan to get started
        </h1>
        <p className="text-slate-300 text-lg">
          You&apos;re signed in, but you don&apos;t have a plan yet. Pick one to open the dashboard.
        </p>
        <div className="pt-4 flex flex-col items-center gap-4">
            <Link href="/pricing" className="inline-block px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold transition-colors">
                See plans
            </Link>
            <p className="text-slate-400 text-sm">
                Just paid? Your plan can take a minute or two to turn on. Refresh this page. If it still doesn&apos;t show after 5 minutes, contact support.
            </p>
            <Link href="/contact" className="text-blue-400 hover:text-blue-300 underline underline-offset-4">
                Contact support
            </Link>
            <Link href="/" className="text-slate-500 hover:text-slate-300 text-sm">
                Return to Home
            </Link>
        </div>
      </div>
    </div>
  );
}
