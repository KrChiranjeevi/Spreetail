'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LogOut, Plus, Users, Wallet, Activity, ArrowUpRight, ArrowDownLeft } from 'lucide-react';

interface User {
  id: string;
  name: string;
  email: string;
}

interface Group {
  id: string;
  name: string;
  memberships: { user: { name: string } }[];
}

interface GroupWithBalance extends Group {
  userBalance?: number;
}

interface AuditLog {
  id: string;
  action: string;
  entityType: string;
  createdAt: string;
  user?: { name: string };
  newValue?: string;
}

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [groups, setGroups] = useState<GroupWithBalance[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Group creation modal state
  const [newGroupName, setNewGroupName] = useState('');
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [showModal, setShowModal] = useState(false);
  
  const [globalBalance, setGlobalBalance] = useState(0);

  useEffect(() => {
    async function loadData() {
      try {
        const meRes = await fetch('/api/auth/me');
        const meData = await meRes.json();
        if (!meData.user) {
          router.replace('/login');
          return;
        }
        setUser(meData.user);

        const groupsRes = await fetch('/api/groups');
        const groupsData = await groupsRes.json();
        const loadedGroups = groupsData.groups || [];
        setGroups(loadedGroups);

        // Fetch audit logs
        const auditRes = await fetch('/api/audit-logs');
        const auditData = await auditRes.json();
        setAuditLogs(auditData.logs || []);

        setLoading(false);

        // Fetch balances for each group to compute overall stats
        let totalGlobal = 0;
        const updatedGroups = [...loadedGroups];

        for (let i = 0; i < updatedGroups.length; i++) {
          const g = updatedGroups[i];
          try {
            const balRes = await fetch(`/api/groups/${g.id}/balances`);
            const balData = await balRes.json();
            const userBal = balData.balances?.find((b: any) => b.userId === meData.user.id);
            if (userBal) {
              updatedGroups[i].userBalance = userBal.netBalance;
              totalGlobal += userBal.netBalance;
            } else {
              updatedGroups[i].userBalance = 0;
            }
          } catch (e) {
            console.error('Error fetching balance for group', g.id, e);
          }
        }
        setGroups(updatedGroups);
        setGlobalBalance(totalGlobal);
      } catch (err) {
        console.error('Dashboard load error:', err);
        router.replace('/login');
      }
    }
    loadData();
  }, [router]);

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      router.replace('/login');
    } catch (err) {
      console.error(err);
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;

    setCreatingGroup(true);
    try {
      const res = await fetch('/api/groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newGroupName }),
      });

      if (!res.ok) throw new Error('Failed to create group');
      const data = await res.json();
      
      setGroups(prev => [...prev, { ...data.group, userBalance: 0 }]);
      setNewGroupName('');
      setShowModal(false);
      
      // Refresh audit logs
      const auditRes = await fetch('/api/audit-logs');
      const auditData = await auditRes.json();
      setAuditLogs(auditData.logs || []);
    } catch (err) {
      console.error(err);
    } finally {
      setCreatingGroup(false);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center bg-slate-950 text-white min-h-screen">
        <div className="text-center space-y-4">
          <div className="relative w-12 h-12 mx-auto">
            <div className="absolute inset-0 border-4 border-emerald-500/20 rounded-full"></div>
            <div className="absolute inset-0 border-4 border-t-emerald-500 rounded-full animate-spin"></div>
          </div>
          <p className="text-slate-400 text-sm">Loading dashboard details...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 bg-slate-950 text-slate-100 min-h-screen flex flex-col font-sans">
      {/* Header bar */}
      <header className="border-b border-slate-800 bg-slate-900/40 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-500 to-indigo-500 flex items-center justify-center font-bold text-white shadow-lg shadow-emerald-500/10">
              $
            </div>
            <span className="font-bold text-lg tracking-tight bg-gradient-to-r from-slate-100 to-slate-300 bg-clip-text text-transparent">
              Shared Expenses
            </span>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right hidden sm:block">
              <div className="text-sm font-semibold text-slate-200">{user?.name}</div>
              <div className="text-xxs text-slate-400">{user?.email}</div>
            </div>
            <button
              onClick={handleLogout}
              className="p-2 text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded-xl transition cursor-pointer"
              title="Log Out"
            >
              <LogOut size={20} />
            </button>
          </div>
        </div>
      </header>

      {/* Main dashboard content */}
      <main className="max-w-7xl mx-auto px-6 py-8 flex-1 w-full space-y-8">
        
        {/* Welcome Section */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-3xl font-extrabold tracking-tight text-slate-100">
              Welcome back, {user?.name}!
            </h2>
            <p className="text-slate-400 text-sm mt-1">
              Here's a summary of your shared assets and expenses.
            </p>
          </div>
          <button
            onClick={() => setShowModal(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-950 font-semibold rounded-xl shadow-lg transition active:scale-[0.98] cursor-pointer"
          >
            <Plus size={18} />
            New Group
          </button>
        </div>

        {/* Global Summary Stats */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          
          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 flex items-center gap-4 relative overflow-hidden shadow-xl">
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl">
              <Wallet size={24} />
            </div>
            <div>
              <div className="text-xxs text-slate-400 uppercase tracking-wider font-semibold">Total Net Balance</div>
              <div className={`text-2xl font-bold mt-1 flex items-center ${globalBalance > 0.01 ? 'text-emerald-400' : globalBalance < -0.01 ? 'text-rose-400' : 'text-slate-300'}`}>
                {globalBalance > 0.01 && <ArrowUpRight size={20} className="mr-1 inline" />}
                {globalBalance < -0.01 && <ArrowDownLeft size={20} className="mr-1 inline" />}
                {globalBalance > 0.01 ? `+${globalBalance.toLocaleString()}` : globalBalance.toLocaleString()} INR
              </div>
            </div>
            <div className="absolute right-0 top-0 w-24 h-24 bg-gradient-to-bl from-emerald-500/5 to-transparent rounded-bl-full pointer-events-none"></div>
          </div>

          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 flex items-center gap-4 relative overflow-hidden shadow-xl">
            <div className="p-3 bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 rounded-xl">
              <Users size={24} />
            </div>
            <div>
              <div className="text-xxs text-slate-400 uppercase tracking-wider font-semibold">Active Groups</div>
              <div className="text-2xl font-bold text-slate-100 mt-1">{groups.length} Groups</div>
            </div>
            <div className="absolute right-0 top-0 w-24 h-24 bg-gradient-to-bl from-indigo-500/5 to-transparent rounded-bl-full pointer-events-none"></div>
          </div>

          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 flex items-center gap-4 relative overflow-hidden shadow-xl">
            <div className="p-3 bg-amber-500/10 border border-amber-500/20 text-amber-400 rounded-xl">
              <Activity size={24} />
            </div>
            <div>
              <div className="text-xxs text-slate-400 uppercase tracking-wider font-semibold">Audit Activity</div>
              <div className="text-2xl font-bold text-slate-100 mt-1">{auditLogs.length} Events</div>
            </div>
            <div className="absolute right-0 top-0 w-24 h-24 bg-gradient-to-bl from-amber-500/5 to-transparent rounded-bl-full pointer-events-none"></div>
          </div>

        </div>

        {/* Groups Grid list */}
        <div className="space-y-4">
          <h3 className="text-lg font-bold text-slate-200 flex items-center gap-2">
            <Users size={18} className="text-emerald-400" />
            Your Expense Groups
          </h3>

          {groups.length === 0 ? (
            <div className="bg-slate-900/30 border border-slate-800/80 rounded-2xl p-12 text-center max-w-lg mx-auto space-y-4">
              <Users size={40} className="mx-auto text-slate-600" />
              <div className="font-semibold text-slate-300">No Groups Found</div>
              <p className="text-xs text-slate-400">
                You aren't member of any expense group yet. Create one or ask an administrator to add you.
              </p>
              <button
                onClick={() => setShowModal(true)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-950 font-semibold rounded-lg text-sm shadow transition"
              >
                Create a Group
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {groups.map((group) => {
                const bal = group.userBalance ?? 0;
                
                return (
                  <div
                    key={group.id}
                    onClick={() => router.push(`/groups/${group.id}`)}
                    className="bg-slate-900/50 hover:bg-slate-900 border border-slate-800/80 hover:border-slate-700/80 rounded-2xl p-6 shadow-md hover:shadow-lg transition cursor-pointer flex flex-col justify-between h-48 group relative overflow-hidden"
                  >
                    <div className="space-y-2">
                      <div className="flex justify-between items-start">
                        <h4 className="text-xl font-bold text-slate-100 group-hover:text-emerald-400 transition">
                          {group.name}
                        </h4>
                        <span className="text-xxs px-2.5 py-1 bg-slate-800 text-slate-400 rounded-full border border-slate-700">
                          {group.memberships.length} members
                        </span>
                      </div>

                      <p className="text-xs text-slate-400 line-clamp-1">
                        Members: {group.memberships.map((m) => m.user.name).join(', ')}
                      </p>
                    </div>

                    <div className="border-t border-slate-800/60 pt-4 flex justify-between items-center bg-slate-900/20">
                      <span className="text-xs text-slate-400">Your Net Balance</span>
                      <span className={`text-base font-bold ${bal > 0.01 ? 'text-emerald-400' : bal < -0.01 ? 'text-rose-400' : 'text-slate-400'}`}>
                        {bal > 0.01 ? `+${bal.toLocaleString()} INR` : `${bal.toLocaleString()} INR`}
                      </span>
                    </div>

                    {/* Gradient background hover effect */}
                    <div className="absolute inset-0 bg-gradient-to-tr from-emerald-500/0 via-indigo-500/0 to-indigo-500/0 group-hover:from-emerald-500/1 group-hover:to-indigo-500/2 pointer-events-none transition-all duration-300"></div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Audit Log Activity Feed widget */}
        <div className="space-y-4 bg-slate-900/20 border border-slate-800/60 rounded-2xl p-6">
          <h3 className="text-lg font-bold text-slate-200 flex items-center gap-2">
            <Activity size={18} className="text-amber-400" />
            Recent Security & Audit Logs
          </h3>

          <div className="space-y-3 max-h-60 overflow-y-auto pr-2">
            {auditLogs.length === 0 ? (
              <div className="text-center text-xs text-slate-500 py-6">No recent events logged.</div>
            ) : (
              auditLogs.slice(0, 10).map((log) => {
                let details = '';
                try {
                  const val = JSON.parse(log.newValue || '{}');
                  if (log.action === 'CREATE' && log.entityType === 'EXPENSE') {
                    details = `"${val.description}" of amount ${val.currency} ${val.amount}`;
                  } else if (log.action === 'IMPORT') {
                    details = `Parsed batch with ${val.totalRows} lines, found ${val.totalAnomalies} anomalies`;
                  } else if (log.action === 'DELETE') {
                    details = `Removed ${log.entityType.toLowerCase()}`;
                  } else {
                    details = JSON.stringify(val);
                  }
                } catch {
                  details = log.newValue || '';
                }

                // Make description pretty
                if (details.length > 80) details = details.slice(0, 80) + '...';

                return (
                  <div key={log.id} className="flex justify-between items-center text-xs p-3 bg-slate-950/60 border border-slate-850 rounded-xl">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded text-xxs font-semibold ${
                          log.action === 'CREATE' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' :
                          log.action === 'DELETE' ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20' :
                          'bg-indigo-500/10 text-indigo-400 border border-indigo-500/20'
                        }`}>
                          {log.action}
                        </span>
                        <span className="text-slate-350 font-medium">{log.entityType}</span>
                        <span className="text-slate-500">by {log.user?.name || 'System'}</span>
                      </div>
                      <div className="text-slate-450 truncate font-mono text-xxs max-w-md sm:max-w-xl">{details}</div>
                    </div>
                    <div className="text-xxs text-slate-500">
                      {new Date(log.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

      </main>

      {/* Create Group Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setShowModal(false)}></div>
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative z-10 space-y-4 animate-in fade-in zoom-in duration-200">
            <h3 className="text-xl font-bold text-slate-100">Create New Expense Group</h3>
            <p className="text-xs text-slate-400">
              Provide a name for your group (e.g. "Sweet Home", "Goa Trip"). You will automatically be added as the first member.
            </p>
            <form onSubmit={handleCreateGroup} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
                  Group Name
                </label>
                <input
                  type="text"
                  required
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="e.g. Sweet Home"
                  className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 placeholder-slate-600 focus:outline-none focus:border-slate-700 transition"
                />
              </div>
              <div className="flex gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 border border-slate-800 hover:border-slate-700 text-slate-300 rounded-xl text-sm transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingGroup || !newGroupName.trim()}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-950 font-semibold rounded-xl text-sm shadow transition disabled:opacity-50"
                >
                  {creatingGroup ? 'Creating...' : 'Create Group'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
