'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to log in');
      }

      router.replace('/dashboard');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleQuickLogin = async (demoEmail: string) => {
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: demoEmail, password: 'password123' }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to log in');
      }

      router.replace('/dashboard');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const demoUsers = [
    { name: 'Aisha', email: 'aisha@example.com', desc: 'Flatmate (Feb-Present)' },
    { name: 'Rohan', email: 'rohan@example.com', desc: 'Flatmate (Feb-Present)' },
    { name: 'Priya', email: 'priya@example.com', desc: 'Flatmate (Feb-Present)' },
    { name: 'Meera', email: 'meera@example.com', desc: 'Flatmate (Feb-Mar 29)' },
    { name: 'Sam', email: 'sam@example.com', desc: 'Flatmate (Apr 8-Present)' },
  ];

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-6 bg-slate-950 text-slate-100 min-h-screen relative overflow-hidden">
      {/* Decorative gradient glow */}
      <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none"></div>
      <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none"></div>

      <div className="w-full max-w-md space-y-8 relative z-10">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-gradient-to-tr from-emerald-500 to-indigo-500 shadow-lg shadow-emerald-500/20 text-white font-bold text-xl mb-2">
            $
          </div>
          <h1 className="text-3xl font-bold tracking-tight bg-gradient-to-r from-slate-100 via-slate-200 to-slate-400 bg-clip-text text-transparent">
            Shared Expenses App
          </h1>
          <p className="text-sm text-slate-400">
            Log in to manage expenses, track timeline & settle balances
          </p>
        </div>

        {/* Login Form Card */}
        <div className="bg-slate-900/60 backdrop-blur-xl border border-slate-800 rounded-2xl p-8 shadow-2xl shadow-black/50 space-y-6">
          {error && (
            <div className="p-3 text-xs bg-red-500/10 border border-red-500/20 text-red-400 rounded-lg">
              {error}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-4 py-3 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 placeholder-slate-600 focus:outline-none focus:border-slate-700 focus:ring-1 focus:ring-slate-700 transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
                Password
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-4 py-3 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 placeholder-slate-600 focus:outline-none focus:border-slate-700 focus:ring-1 focus:ring-slate-700 transition"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 bg-slate-100 hover:bg-slate-200 text-slate-950 font-semibold rounded-xl shadow-lg transition active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none"
            >
              {loading ? 'Logging in...' : 'Log In'}
            </button>
          </form>

          <div className="text-center text-xs text-slate-400">
            Don't have an account?{' '}
            <Link href="/register" className="text-emerald-400 hover:underline">
              Create an account
            </Link>
          </div>
        </div>

        {/* Quick Demo Login shortcuts */}
        <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6 space-y-4">
          <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Quick Demo Shortcuts (Password: password123)
          </div>
          <div className="grid grid-cols-1 gap-2">
            {demoUsers.map((user) => (
              <button
                key={user.name}
                type="button"
                onClick={() => handleQuickLogin(user.email)}
                disabled={loading}
                className="flex items-center justify-between px-4 py-3 bg-slate-900/60 hover:bg-slate-800/60 border border-slate-800/60 hover:border-slate-700 rounded-xl transition text-left group"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-200 group-hover:text-emerald-400 transition">
                    {user.name}
                  </div>
                  <div className="text-xxs text-slate-500">{user.desc}</div>
                </div>
                <div className="text-xxs px-2 py-1 bg-slate-800 text-slate-400 rounded-md border border-slate-700 group-hover:bg-emerald-500/10 group-hover:text-emerald-400 transition">
                  Quick Login &rarr;
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
