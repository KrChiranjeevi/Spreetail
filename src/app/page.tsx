'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function RootPage() {
  const router = useRouter();

  useEffect(() => {
    async function checkAuth() {
      try {
        const res = await fetch('/api/auth/me');
        const data = await res.json();
        if (data.user) {
          router.replace('/dashboard');
        } else {
          router.replace('/login');
        }
      } catch (err) {
        console.error(err);
        router.replace('/login');
      }
    }
    checkAuth();
  }, [router]);

  return (
    <div className="flex-1 flex items-center justify-center bg-radial from-slate-900 via-slate-950 to-black text-white">
      <div className="text-center space-y-4">
        <div className="relative w-16 h-16 mx-auto">
          <div className="absolute inset-0 border-4 border-emerald-500/20 rounded-full"></div>
          <div className="absolute inset-0 border-4 border-t-emerald-500 rounded-full animate-spin"></div>
        </div>
        <h1 className="text-xl font-medium tracking-wide bg-gradient-to-r from-slate-200 to-slate-400 bg-clip-text text-transparent">
          Loading Shared Expenses...
        </h1>
      </div>
    </div>
  );
}
