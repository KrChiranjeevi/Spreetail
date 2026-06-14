'use client';

import { useEffect, useState, use } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { 
  ArrowLeft, Users, CreditCard, DollarSign, Calendar, RefreshCw, 
  Trash2, Plus, Check, X, AlertTriangle, FileText, CheckCircle, 
  ChevronDown, ChevronRight, Settings, Info, ShieldAlert, BookOpen
} from 'lucide-react';

interface User {
  id: string;
  name: string;
  email: string;
}

interface GroupMember {
  id: string;
  joinedAt: string;
  leftAt: string | null;
  isGuest: boolean;
  user: {
    id: string;
    name: string;
    email: string;
  };
}

interface Allocation {
  id: string;
  userId: string;
  shareAmount: number;
  shareDetails: number;
  user: { name: string };
}

interface Expense {
  id: string;
  description: string;
  amount: number;
  currency: string;
  date: string;
  splitType: string;
  notes: string | null;
  paidBy: { id: string; name: string };
  allocations: Allocation[];
}

interface Payment {
  id: string;
  amount: number;
  currency: string;
  date: string;
  notes: string | null;
  payer: { id: string; name: string };
  receiver: { id: string; name: string };
}

interface GroupDetail {
  id: string;
  name: string;
  memberships: GroupMember[];
  expenses: Expense[];
  payments: Payment[];
}

export default function GroupPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const { id: groupId } = use(params);

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [group, setGroup] = useState<GroupDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'transactions' | 'members' | 'import' | 'balances' | 'settings'>('transactions');

  // Error/Success state
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // 1. Transactions Tab States
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  
  // Expense Form State
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCurrency, setExpCurrency] = useState('INR');
  const [expPaidBy, setExpPaidBy] = useState('');
  const [expDate, setExpDate] = useState(new Date().toISOString().split('T')[0]);
  const [expSplitType, setExpSplitType] = useState('EQUAL');
  const [expSplitWith, setExpSplitWith] = useState<string[]>([]); // User IDs
  const [expSplitDetails, setExpSplitDetails] = useState<Record<string, string>>({}); // UserID -> Value (pct, share, or amount)
  
  // Payment Form State
  const [payPayer, setPayPayer] = useState('');
  const [payReceiver, setPayReceiver] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payCurrency, setPayCurrency] = useState('INR');
  const [payDate, setPayDate] = useState(new Date().toISOString().split('T')[0]);
  const [payNotes, setPayNotes] = useState('');

  // 2. Members Tab States
  const [showMemberModal, setShowMemberModal] = useState(false);
  const [memName, setMemName] = useState('');
  const [memEmail, setMemEmail] = useState('');
  const [memJoinedAt, setMemJoinedAt] = useState(new Date().toISOString().split('T')[0]);
  const [memLeftAt, setMemLeftAt] = useState('');
  const [memIsGuest, setMemIsGuest] = useState(false);

  // 3. Import CSV Tab States
  const [csvText, setCsvText] = useState('');
  const [importStatus, setImportStatus] = useState<'UPLOAD' | 'REVIEW' | 'REPORT'>('UPLOAD');
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  const [batchRows, setBatchRows] = useState<any[]>([]);
  const [resolutions, setResolutions] = useState<Record<string, { chosenAction: string; fixDetails?: any }>>({});
  const [importReport, setImportReport] = useState<any[]>([]);

  // 4. Balances Tab States
  const [balanceSummary, setBalanceSummary] = useState<{ balances: any[]; settlements: any[] } | null>(null);
  const [drillDownUser, setDrillDownUser] = useState<string | null>(null);
  const [drillDownTrace, setDrillDownTrace] = useState<any[]>([]);
  const [traceLoading, setTraceLoading] = useState(false);

  // 5. Settings Tab States
  const [rates, setRates] = useState<any[]>([]);
  const [approvals, setApprovals] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  
  // Rate edit form
  const [rateUsdToInr, setRateUsdToInr] = useState('83.0');
  const [updatingRates, setUpdatingRates] = useState(false);

  // Core Data Fetcher
  const loadGroupData = async () => {
    try {
      const meRes = await fetch('/api/auth/me');
      const meData = await meRes.json();
      if (!meData.user) {
        router.replace('/login');
        return;
      }
      setCurrentUser(meData.user);

      const groupRes = await fetch(`/api/groups/${groupId}`);
      if (!groupRes.ok) {
        router.replace('/dashboard');
        return;
      }
      const groupData = await groupRes.json();
      setGroup(groupData.group);

      // Default payer/member lists setup
      if (groupData.group.memberships.length > 0) {
        const firstMemId = groupData.group.memberships[0].user.id;
        setExpPaidBy(firstMemId);
        setPayPayer(firstMemId);
        if (groupData.group.memberships.length > 1) {
          setPayReceiver(groupData.group.memberships[1].user.id);
        }
        // Check all members for split by default
        setExpSplitWith(groupData.group.memberships.map((m: any) => m.user.id));
      }

      setLoading(false);
    } catch (err) {
      console.error(err);
      router.replace('/dashboard');
    }
  };

  useEffect(() => {
    loadGroupData();
  }, [groupId]);

  // Tab change triggers
  useEffect(() => {
    if (activeTab === 'balances') {
      fetchBalances();
    } else if (activeTab === 'settings') {
      fetchSettingsData();
    }
  }, [activeTab]);

  const fetchBalances = async () => {
    try {
      const res = await fetch(`/api/groups/${groupId}/balances`);
      const data = await res.json();
      setBalanceSummary(data);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchSettingsData = async () => {
    try {
      const ratesRes = await fetch('/api/settings/exchange-rates');
      const ratesData = await ratesRes.json();
      setRates(ratesData.rates || []);
      const rateObj = ratesData.rates?.find((r: any) => r.fromCurrency === 'USD' && r.toCurrency === 'INR');
      if (rateObj) setRateUsdToInr(rateObj.rate.toString());

      const appRes = await fetch('/api/approvals');
      const appData = await appRes.json();
      // Filter approvals relating to this group's expenses/payments
      setApprovals(appData.approvals || []);

      const logsRes = await fetch('/api/audit-logs');
      const logsData = await logsRes.json();
      setAuditLogs(logsData.logs || []);
    } catch (err) {
      console.error(err);
    }
  };

  const showDrillDown = async (userId: string) => {
    setDrillDownUser(userId);
    setTraceLoading(true);
    try {
      const res = await fetch(`/api/groups/${groupId}/balances?userId=${userId}`);
      const data = await res.json();
      setDrillDownTrace(data.trace || []);
    } catch (err) {
      console.error(err);
    } finally {
      setTraceLoading(false);
    }
  };

  const clearMessages = () => {
    setErrorMsg('');
    setSuccessMsg('');
  };

  // ----------------------------------------------------
  // Action Handlers
  // ----------------------------------------------------

  // 1. Create Manual Expense
  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();

    if (!expDesc.trim() || !expAmount || parseFloat(expAmount) <= 0) {
      setErrorMsg('Please specify a description and a positive amount.');
      return;
    }

    if (expSplitWith.length === 0) {
      setErrorMsg('Please select at least one participant to split with.');
      return;
    }

    // Assemble allocations
    const amountVal = parseFloat(expAmount);
    const allocations: any[] = [];

    if (expSplitType === 'EQUAL') {
      const share = amountVal / expSplitWith.length;
      expSplitWith.forEach(uid => {
        allocations.push({ userId: uid, shareAmount: share, shareDetails: 1 });
      });
    } else if (expSplitType === 'PERCENTAGE') {
      let totalPct = 0;
      for (const uid of expSplitWith) {
        const pct = parseFloat(expSplitDetails[uid] || '0');
        totalPct += pct;
        allocations.push({
          userId: uid,
          shareAmount: amountVal * (pct / 100),
          shareDetails: pct
        });
      }
      if (Math.abs(totalPct - 100) > 0.01) {
        setErrorMsg(`Total percentage must sum to exactly 100%. Current sum: ${totalPct}%`);
        return;
      }
    } else if (expSplitType === 'SHARE') {
      let totalShares = 0;
      expSplitWith.forEach(uid => {
        totalShares += parseFloat(expSplitDetails[uid] || '0');
      });
      if (totalShares <= 0) {
        setErrorMsg('Total shares must be greater than 0.');
        return;
      }
      expSplitWith.forEach(uid => {
        const shares = parseFloat(expSplitDetails[uid] || '0');
        allocations.push({
          userId: uid,
          shareAmount: amountVal * (shares / totalShares),
          shareDetails: shares
        });
      });
    } else if (expSplitType === 'UNEQUAL') {
      let sumAmount = 0;
      for (const uid of expSplitWith) {
        const val = parseFloat(expSplitDetails[uid] || '0');
        sumAmount += val;
        allocations.push({
          userId: uid,
          shareAmount: val,
          shareDetails: val
        });
      }
      if (Math.abs(sumAmount - amountVal) > 0.01) {
        setErrorMsg(`Sum of unequal shares (${sumAmount}) must equal the total amount (${amountVal}).`);
        return;
      }
    }

    try {
      const res = await fetch('/api/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          groupId,
          description: expDesc.trim(),
          amount: amountVal,
          currency: expCurrency,
          paidById: expPaidBy,
          date: expDate,
          splitType: expSplitType,
          allocations
        }),
      });

      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || 'Failed to create expense');
      }

      setSuccessMsg('Expense created successfully!');
      setShowExpenseModal(false);
      loadGroupData();
      
      // Reset form
      setExpDesc('');
      setExpAmount('');
      setExpSplitDetails({});
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  // 2. Create Manual Payment
  const handleCreatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();

    if (payPayer === payReceiver) {
      setErrorMsg('Payer and receiver cannot be the same person.');
      return;
    }

    if (!payAmount || parseFloat(payAmount) <= 0) {
      setErrorMsg('Please specify a positive repayment amount.');
      return;
    }

    try {
      const res = await fetch('/api/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          groupId,
          payerId: payPayer,
          receiverId: payReceiver,
          amount: parseFloat(payAmount),
          currency: payCurrency,
          date: payDate,
          notes: payNotes.trim() || undefined
        }),
      });

      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || 'Failed to create repayment');
      }

      setSuccessMsg('Repayment recorded successfully!');
      setShowPaymentModal(false);
      loadGroupData();

      // Reset
      setPayAmount('');
      setPayNotes('');
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  // 3. Initiate Delete (Destructive approval workflow trigger)
  const handleDeleteItem = async (type: 'EXPENSE' | 'PAYMENT', id: string) => {
    clearMessages();
    const endpoint = type === 'EXPENSE' ? `/api/expenses/${id}` : `/api/payments/${id}`;
    
    try {
      const res = await fetch(endpoint, { method: 'DELETE' });
      const data = await res.json();
      
      if (!res.ok) {
        throw new Error(data.error || 'Deletion failed');
      }

      setSuccessMsg(data.message || 'Request submitted to approval queue.');
      // Scroll to top to see message
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  // 4. Add Member / Guest to timeline
  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();

    if (!memName.trim()) {
      setErrorMsg('Name is required.');
      return;
    }

    try {
      const res = await fetch(`/api/groups/${groupId}/members`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: memName.trim(),
          email: memEmail.trim() || undefined,
          joinedAt: memJoinedAt,
          leftAt: memLeftAt.trim() || undefined,
          isGuest: memIsGuest
        }),
      });

      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || 'Failed to add member');
      }

      setSuccessMsg('Member timeline updated!');
      setShowMemberModal(false);
      loadGroupData();
      
      // Reset
      setMemName('');
      setMemEmail('');
      setMemLeftAt('');
      setMemIsGuest(false);
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  // 5. CSV Upload Processing
  const handleCSVUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();

    if (!csvText.trim()) {
      setErrorMsg('Please paste your CSV data.');
      return;
    }

    try {
      const res = await fetch('/api/import/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          groupId,
          csvText: csvText,
          fileName: 'expenses_export.csv'
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to parse CSV');
      }

      setActiveBatchId(data.batchId);
      
      // Load batch details
      const batchRes = await fetch(`/api/import/batch/${data.batchId}`);
      const batchData = await batchRes.json();
      setBatchRows(batchData.batch.rows || []);
      
      // Initialize resolutions state
      const initialResolutions: Record<string, any> = {};
      batchData.batch.rows.forEach((row: any) => {
        row.anomalies.forEach((an: any) => {
          initialResolutions[an.id] = {
            chosenAction: an.severity === 'WARNING' ? 'APPROVE_AS_IS' : 'FIX_VALUE',
            fixDetails: {}
          };
        });
      });
      setResolutions(initialResolutions);

      setImportStatus('REVIEW');
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleUpdateResolution = (anomalyId: string, field: string, val: any) => {
    setResolutions(prev => {
      const current = prev[anomalyId] || { chosenAction: 'APPROVE_AS_IS', fixDetails: {} };
      if (field === 'chosenAction') {
        return {
          ...prev,
          [anomalyId]: {
            ...current,
            chosenAction: val
          }
        };
      } else {
        return {
          ...prev,
          [anomalyId]: {
            ...current,
            fixDetails: {
              ...current.fixDetails,
              [field]: val
            }
          }
        };
      }
    });
  };

  // Submit Anomaly Resolutions
  const handleSubmitResolutions = async () => {
    clearMessages();
    if (!activeBatchId) return;

    const formattedResolutions = Object.keys(resolutions).map(anomalyId => ({
      anomalyId,
      chosenAction: resolutions[anomalyId].chosenAction,
      fixDetails: resolutions[anomalyId].fixDetails
    }));

    try {
      const res = await fetch(`/api/import/batch/${activeBatchId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resolutions: formattedResolutions })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save resolutions');
      }

      // Refresh rows
      setBatchRows(data.batch.rows || []);
      setSuccessMsg('Resolutions saved! You can now apply the import if all blocking issues are resolved.');
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  // Apply Import Batch
  const handleApplyImport = async () => {
    clearMessages();
    if (!activeBatchId) return;

    try {
      const res = await fetch(`/api/import/batch/${activeBatchId}/apply`, {
        method: 'POST'
      });

      const data = await res.json();
      if (!res.ok) {
        // Violations are caught here, e.g. missing exchange rates
        throw new Error(data.error || 'Failed to apply batch');
      }

      setImportReport(data.report || []);
      setImportStatus('REPORT');
      setSuccessMsg(`Successfully imported batch! Created ${data.appliedExpensesCount} expenses and ${data.appliedPaymentsCount} repayments.`);
      loadGroupData();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  // 6. Manage Exchange Rates (Settings)
  const handleUpdateExchangeRates = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();
    setUpdatingRates(true);

    try {
      const res = await fetch('/api/settings/exchange-rates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fromCurrency: 'USD',
          toCurrency: 'INR',
          rate: parseFloat(rateUsdToInr)
        })
      });

      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || 'Failed to update rates');
      }

      setSuccessMsg('USD-INR exchange rates updated!');
      fetchSettingsData();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setUpdatingRates(false);
    }
  };

  // 7. Process Approvals (Approve / Reject)
  const handleProcessApproval = async (approvalId: string, actionStatus: 'APPROVED' | 'REJECTED') => {
    clearMessages();
    try {
      const res = await fetch('/api/approvals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approvalId, actionStatus })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to process approval');
      }

      setSuccessMsg(`Request was successfully ${actionStatus.toLowerCase()}.`);
      fetchSettingsData();
      loadGroupData();
    } catch (err: any) {
      setErrorMsg(err.message);
      window.scrollTo({ top: 0, behavior: 'smooth' });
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
          <p className="text-slate-400 text-sm">Loading group workspace...</p>
        </div>
      </div>
    );
  }

  const allMembers = group?.memberships || [];
  const activeTransactions = [
    ...(group?.expenses.map(e => ({ ...e, txnType: 'EXPENSE' as const })) || []),
    ...(group?.payments.map(p => ({ ...p, txnType: 'PAYMENT' as const })) || [])
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  return (
    <div className="flex-1 bg-slate-950 text-slate-100 min-h-screen flex flex-col font-sans">
      
      {/* Header bar */}
      <header className="border-b border-slate-800 bg-slate-900/40 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link href="/dashboard" className="p-2 text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-xl transition">
              <ArrowLeft size={18} />
            </Link>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-500 to-indigo-500 flex items-center justify-center font-bold text-white shadow-lg">
                $
              </div>
              <div>
                <h1 className="font-bold text-lg text-slate-100 tracking-tight leading-tight">
                  {group?.name}
                </h1>
                <p className="text-xxs text-slate-400">Expense Workspace</p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="text-right hidden sm:block">
              <div className="text-xs font-semibold text-slate-350">{currentUser?.name}</div>
            </div>
            <span className="text-xxs px-2.5 py-1 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-full">
              Logged In
            </span>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-7xl mx-auto px-6 py-8 flex-1 w-full space-y-6">
        
        {/* Alerts Center */}
        {errorMsg && (
          <div className="p-4 bg-red-500/10 border border-red-500/20 text-red-400 rounded-2xl flex items-start gap-3">
            <AlertTriangle className="shrink-0 mt-0.5" size={18} />
            <div className="text-xs leading-relaxed">
              <span className="font-bold">Error:</span> {errorMsg}
            </div>
          </div>
        )}

        {successMsg && (
          <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-2xl flex items-start gap-3">
            <CheckCircle className="shrink-0 mt-0.5" size={18} />
            <div className="text-xs leading-relaxed">
              <span className="font-bold">Success:</span> {successMsg}
            </div>
          </div>
        )}

        {/* Tab Switcher */}
        <div className="flex border-b border-slate-800 bg-slate-900/20 p-1.5 rounded-xl gap-2 w-fit max-w-full overflow-x-auto">
          {[
            { id: 'transactions', label: 'Transactions', icon: CreditCard },
            { id: 'members', label: 'Members Timeline', icon: Users },
            { id: 'import', label: 'Import CSV logs', icon: FileText },
            { id: 'balances', label: 'Balances & P2P', icon: DollarSign },
            { id: 'settings', label: 'Settings & Approvals', icon: Settings },
          ].map(tab => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => { setActiveTab(tab.id as any); clearMessages(); }}
                className={`flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition whitespace-nowrap cursor-pointer ${
                  active 
                    ? 'bg-slate-800 text-slate-100 shadow-sm border border-slate-700/60' 
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
                }`}
              >
                <Icon size={14} />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* ==================================================== */}
        {/* TRANSACTIONS TAB */}
        {/* ==================================================== */}
        {activeTab === 'transactions' && (
          <div className="space-y-6">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="text-xl font-bold text-slate-100">Ledger Activity</h3>
                <p className="text-xs text-slate-400">All expenses and repayments recorded inside this group.</p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setShowPaymentModal(true)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 border border-slate-850 hover:border-slate-700 hover:bg-slate-900 text-slate-300 font-semibold rounded-xl text-xs shadow transition active:scale-[0.98] cursor-pointer"
                >
                  <DollarSign size={14} />
                  Record Repayment
                </button>
                <button
                  onClick={() => setShowExpenseModal(true)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-950 font-semibold rounded-xl text-xs shadow transition active:scale-[0.98] cursor-pointer"
                >
                  <Plus size={14} />
                  Add Expense
                </button>
              </div>
            </div>

            {activeTransactions.length === 0 ? (
              <div className="bg-slate-900/20 border border-slate-850/60 rounded-2xl p-12 text-center space-y-4">
                <CreditCard size={32} className="mx-auto text-slate-600" />
                <div className="text-sm font-semibold text-slate-350">The Ledger is Empty</div>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Start by adding expenses manually or pasting export logs in the "Import CSV logs" tab.
                </p>
              </div>
            ) : (
              <div className="bg-slate-900/40 border border-slate-850 rounded-2xl overflow-hidden shadow-xl">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-800 text-xxs font-bold text-slate-450 uppercase tracking-wider bg-slate-900/80">
                        <th className="px-6 py-4">Date</th>
                        <th className="px-6 py-4">Description</th>
                        <th className="px-6 py-4">Payer</th>
                        <th className="px-6 py-4">Amount</th>
                        <th className="px-6 py-4">Split Details</th>
                        <th className="px-6 py-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 text-xs">
                      {activeTransactions.map(txn => {
                        const isExp = txn.txnType === 'EXPENSE';
                        const displayAmt = `${txn.currency} ${txn.amount.toLocaleString()}`;
                        
                        return (
                          <tr key={txn.id} className="hover:bg-slate-900/35 transition">
                            <td className="px-6 py-4 whitespace-nowrap text-slate-400 font-mono">
                              {new Date(txn.date).toLocaleDateString([], { month: 'short', day: '2-digit', year: 'numeric' })}
                            </td>
                            <td className="px-6 py-4 font-semibold text-slate-200">
                              <div className="flex flex-col">
                                <span>{isExp ? (txn as any).description : ((txn as any).notes || 'Repayment')}</span>
                                {isExp && txn.notes && <span className="text-xxs text-slate-500 font-normal mt-0.5">{txn.notes}</span>}
                              </div>
                            </td>
                            <td className="px-6 py-4 text-slate-300">
                              {isExp ? (txn as any).paidBy?.name : (txn as any).payer?.name}
                            </td>
                            <td className="px-6 py-4 font-semibold">
                              <span className={isExp ? 'text-indigo-400' : 'text-emerald-400'}>
                                {isExp ? displayAmt : `Repayment: ${displayAmt}`}
                              </span>
                            </td>
                            <td className="px-6 py-4 text-slate-400">
                              {isExp ? (
                                <div className="space-y-0.5">
                                  <div className="text-xxs font-semibold uppercase tracking-wider text-slate-500">{txn.splitType.toLowerCase()} split</div>
                                  <div className="text-xxs leading-relaxed">
                                    {(txn as any).allocations?.map((a: any) => `${a.user.name} (${txn.currency} ${a.shareAmount.toFixed(0)})`).join(', ')}
                                  </div>
                                </div>
                              ) : (
                                <span className="text-xxs text-slate-500 italic">
                                  Received by {(txn as any).receiver?.name}
                                </span>
                              )}
                            </td>
                            <td className="px-6 py-4 text-right whitespace-nowrap">
                              <button
                                onClick={() => handleDeleteItem(isExp ? 'EXPENSE' : 'PAYMENT', txn.id)}
                                className="p-2 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition"
                                title="Request Deletion"
                              >
                                <Trash2 size={14} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================================================== */}
        {/* MEMBERS TIMELINE TAB */}
        {/* ==================================================== */}
        {activeTab === 'members' && (
          <div className="space-y-6">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="text-xl font-bold text-slate-100">Membership & Guests Timeline</h3>
                <p className="text-xs text-slate-400">Manage who participated in splits and during which periods.</p>
              </div>
              <button
                onClick={() => setShowMemberModal(true)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-950 font-semibold rounded-xl text-xs shadow transition active:scale-[0.98] cursor-pointer"
              >
                <Plus size={14} />
                Add Member/Guest
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              
              {/* Members List Table */}
              <div className="lg:col-span-2 bg-slate-900/40 border border-slate-850 rounded-2xl p-6 shadow-xl space-y-4">
                <h4 className="font-bold text-sm text-slate-200 flex items-center gap-2">
                  <Users size={16} className="text-emerald-400" />
                  Timeline Log
                </h4>

                <div className="space-y-3">
                  {allMembers.map((member) => {
                    const hasLeft = !!member.leftAt;
                    return (
                      <div key={member.id} className="flex justify-between items-center p-4 bg-slate-950/50 border border-slate-850 rounded-xl">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-slate-250">{member.user.name}</span>
                            {member.isGuest && (
                              <span className="px-2 py-0.5 bg-amber-500/10 text-amber-400 border border-amber-500/20 rounded text-xxs font-bold">
                                Guest
                              </span>
                            )}
                            {!hasLeft ? (
                              <span className="px-2 py-0.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded text-xxs font-bold">
                                Active Member
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 bg-slate-800 text-slate-500 border border-slate-700 rounded text-xxs font-bold">
                                Past Member
                              </span>
                            )}
                          </div>
                          <div className="text-xxs text-slate-450 font-mono">
                            Joined: {new Date(member.joinedAt).toLocaleDateString()}
                            {hasLeft && ` | Left: ${new Date(member.leftAt!).toLocaleDateString()}`}
                          </div>
                        </div>

                        {/* Fast date editor shortcuts */}
                        <div className="flex gap-1">
                          <button
                            onClick={() => {
                              setMemName(member.user.name);
                              setMemEmail(member.user.email);
                              setMemJoinedAt(new Date(member.joinedAt).toISOString().split('T')[0]);
                              setMemLeftAt(member.leftAt ? new Date(member.leftAt).toISOString().split('T')[0] : '');
                              setMemIsGuest(member.isGuest);
                              setShowMemberModal(true);
                            }}
                            className="px-2.5 py-1.5 border border-slate-800 hover:border-slate-700 text-slate-400 hover:text-slate-200 rounded-lg text-xxs font-semibold transition cursor-pointer"
                          >
                            Edit Window
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Business Rule card */}
              <div className="bg-slate-900/30 border border-slate-850/80 rounded-2xl p-6 space-y-4 text-slate-400 leading-relaxed text-xs">
                <h4 className="font-bold text-sm text-slate-200 flex items-center gap-2">
                  <Info size={16} className="text-indigo-400" />
                  Timeline Mechanics
                </h4>
                <p>
                  To handle real-world scenarios where flatmates move in and out, expenses are evaluated based on their exact transaction date:
                </p>
                <ul className="list-disc pl-4 space-y-2">
                  <li>
                    When importing or creating an expense, participant shares are only validated against their active membership duration.
                  </li>
                  <li>
                    If a participant has left before the expense date, the system flags a <span className="text-rose-400 font-semibold">DATE_MEMBERSHIP_CONFLICT</span> anomaly.
                  </li>
                  <li>
                    One-off guests (e.g. Sam or Dev during guest stays) can participate in splits without permanent membership restrictions.
                  </li>
                </ul>
              </div>

            </div>
          </div>
        )}

        {/* ==================================================== */}
        {/* IMPORT CSV TAB */}
        {/* ==================================================== */}
        {activeTab === 'import' && (
          <div className="space-y-6">
            
            {/* Steps breadcrumb */}
            <div className="flex items-center gap-4 text-xs font-semibold text-slate-400 bg-slate-900/40 p-3 rounded-xl border border-slate-850 w-fit">
              <span className={importStatus === 'UPLOAD' ? 'text-emerald-400' : ''}>1. Upload Raw CSV</span>
              <ChevronRight size={14} />
              <span className={importStatus === 'REVIEW' ? 'text-emerald-400' : ''}>2. Review & Resolve Anomalies</span>
              <ChevronRight size={14} />
              <span className={importStatus === 'REPORT' ? 'text-emerald-400' : ''}>3. Pipeline Report</span>
            </div>

            {/* STEP 1: UPLOAD */}
            {importStatus === 'UPLOAD' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 space-y-4">
                  <div>
                    <h3 className="text-xl font-bold text-slate-100">Paste Export CSV Logs</h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Upload the messy CSV export file directly to parse rows, detect validation warnings, and correct data.
                    </p>
                  </div>

                  <form onSubmit={handleCSVUpload} className="space-y-4">
                    <textarea
                      rows={14}
                      value={csvText}
                      onChange={(e) => setCsvText(e.target.value)}
                      placeholder="date,description,paid_by,amount,currency,split_type,split_with,split_details,notes&#10;01-02-2026,February rent,Aisha,48000,INR,equal,Aisha;Rohan;Priya;Meera,,&#10;14-02-2026,Valentine party prep,Rohan,5000,INR,equal,Aisha;Rohan;Priya;Meera,,&#10;..."
                      className="w-full px-4 py-3 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 placeholder-slate-650 focus:outline-none focus:border-slate-700 transition font-mono text-xs leading-relaxed"
                    />

                    <div className="flex gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => setCsvText(`date,description,paid_by,amount,currency,split_type,split_with,split_details,notes
01-02-2026,February rent,Aisha,48000,INR,equal,Aisha;Rohan;Priya;Meera,,
10-02-2026,Electricity Feb,Aisha,"1,200",INR,equal,Aisha;Rohan;Priya;Meera,,
14-02-2026,Valentine party prep,Rohan,5000,INR,equal,Aisha;Rohan;Priya;Meera,,
14-02-2026,Valentine party prep,Rohan,5000,INR,equal,Aisha;Rohan;Priya;Meera,,this is a duplicate
14-02-2026,Rohan paid Aisha back,Rohan,5000,INR,,Aisha,,this is a settlement
15-02-2026,Sunday dinner,Priya,4000,INR,percentage,Aisha;Rohan;Priya;Meera,Aisha 30%; Rohan 30%; Priya 30%; Meera 20%,split is 110%
22-02-2026,Pizza party,Rohan,3200,INR,equal,Aisha;Rohan;Priya;Meera;Dev,,Dev is a guest
26-02-2026,Parasailing refund,Dev,-30,USD,equal,Aisha;Rohan;Priya;Dev,,one slot got cancelled
27-02-2026,Ambiguous date cost,Meera,3000,INR,equal,Aisha;Rohan;Priya;Meera,,Mar-14
28-02-2026,Dinner order Swiggy,Priya,0,INR,equal,Aisha;Rohan;Priya;Meera,,counted twice earlier - fixing later
02-04-2026,Groceries BigBasket,Priya,2640,INR,equal,Aisha;Rohan;Priya;Meera,,oops Meera still in the group list
04-05-2026,Weekend trip car hire,Rohan,6000,INR,equal,Aisha;Rohan;Priya;Sam,,04-05-2026 is ambiguous date
10-04-2026,April WiFi,Rohan,1200,INR,equal,Aisha;Rohan;Priya;Sam,,`)}
                        className="px-4 py-2 border border-slate-800 hover:border-slate-700 text-slate-400 hover:text-slate-200 rounded-xl text-xs font-semibold transition cursor-pointer"
                      >
                        Load Seed Demo CSV
                      </button>
                      <button
                        type="submit"
                        disabled={!csvText.trim()}
                        className="px-5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-950 font-bold rounded-xl text-xs shadow transition cursor-pointer disabled:opacity-50"
                      >
                        Parse & Scan
                      </button>
                    </div>
                  </form>
                </div>

                <div className="bg-slate-900/30 border border-slate-850/80 rounded-2xl p-6 space-y-4 text-slate-400 leading-relaxed text-xs">
                  <h4 className="font-bold text-sm text-slate-200 flex items-center gap-2">
                    <BookOpen size={16} className="text-emerald-400" />
                    CSV Parser Rules
                  </h4>
                  <ul className="list-disc pl-4 space-y-2">
                    <li>The CSV must contain standard columns: `date,description,paid_by,amount,currency,split_type,split_with,split_details,notes`</li>
                    <li>Double quotes with embedded commas (e.g. `"1,200"`) are parsed correctly.</li>
                    <li>Both INR and USD are supported. Applying USD records checks for database exchange rates and blocks if missing.</li>
                    <li>Duplicates are detected based on identical date, payer, amount, and description similarity.</li>
                  </ul>
                </div>
              </div>
            )}

            {/* STEP 2: ANOMALY REVIEW */}
            {importStatus === 'REVIEW' && (
              <div className="space-y-6">
                <div className="flex justify-between items-center flex-wrap gap-4">
                  <div>
                    <h3 className="text-xl font-bold text-slate-100">Anomaly Review Pipeline</h3>
                    <p className="text-xs text-slate-400">Resolve any blocking and warning anomalies before executing the database write.</p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setImportStatus('UPLOAD')}
                      className="px-4 py-2 border border-slate-800 hover:border-slate-700 text-slate-400 hover:text-slate-200 rounded-xl text-xs font-semibold transition"
                    >
                      Re-upload CSV
                    </button>
                    <button
                      onClick={handleSubmitResolutions}
                      className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs shadow transition"
                    >
                      Save Resolutions
                    </button>
                    <button
                      onClick={handleApplyImport}
                      className="px-5 py-2 bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold rounded-xl text-xs shadow transition cursor-pointer"
                    >
                      Apply Import &rarr;
                    </button>
                  </div>
                </div>

                <div className="space-y-4">
                  {batchRows.map((row) => {
                    const rawData = JSON.parse(row.rawData);
                    const anomalies = row.anomalies || [];
                    const hasAnomalies = anomalies.length > 0;
                    
                    return (
                      <div 
                        key={row.id} 
                        className={`border rounded-2xl overflow-hidden shadow-sm transition ${
                          row.status === 'REJECTED' ? 'border-red-900/40 bg-red-950/5' :
                          row.status === 'VALIDATED' ? 'border-slate-850 bg-slate-900/10' :
                          row.status === 'ANOMALY_FIXED' ? 'border-emerald-850/80 bg-emerald-950/5' :
                          'border-amber-900/40 bg-amber-950/5'
                        }`}
                      >
                        {/* Row Header */}
                        <div className="px-6 py-4 flex justify-between items-center flex-wrap gap-2 border-b border-slate-800/60 bg-slate-900/30">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xxs px-2 py-0.5 bg-slate-800 text-slate-400 rounded-md">Row {row.rowNumber}</span>
                              <span className="font-bold text-sm text-slate-250">{rawData.description}</span>
                              <span className="text-xs text-slate-400">| Paid by: <span className="font-semibold">{rawData.paid_by || '(Missing)'}</span> ({rawData.currency} {rawData.amount})</span>
                            </div>
                            <div className="text-xxs text-slate-500 font-mono">
                              Date: {rawData.date} | Split: {rawData.split_type || 'equal'} with {rawData.split_with}
                              {rawData.notes && ` | Notes: ${rawData.notes}`}
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className={`px-2.5 py-0.5 rounded-full text-xxs font-bold ${
                              row.status === 'REJECTED' ? 'bg-rose-500/15 text-rose-400 border border-rose-500/25' :
                              row.status === 'VALIDATED' ? 'bg-slate-800 text-slate-400 border border-slate-700' :
                              row.status === 'ANOMALY_FIXED' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' :
                              'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                            }`}>
                              {row.status}
                            </span>
                          </div>
                        </div>

                        {/* Anomalies List */}
                        {hasAnomalies && (
                          <div className="p-6 space-y-4">
                            {anomalies.map((an: any) => {
                              const res = resolutions[an.id] || { chosenAction: 'APPROVE_AS_IS', fixDetails: {} };
                              
                              return (
                                <div key={an.id} className="p-4 bg-slate-950/80 border border-slate-850 rounded-xl space-y-3">
                                  <div className="flex items-start justify-between gap-4">
                                    <div className="flex gap-2">
                                      <AlertTriangle className={an.severity === 'BLOCKING' ? 'text-rose-400 mt-0.5 shrink-0' : 'text-amber-400 mt-0.5 shrink-0'} size={16} />
                                      <div>
                                        <div className="text-xs font-bold text-slate-200">
                                          {an.type} ({an.severity})
                                        </div>
                                        <div className="text-xxs text-slate-400 mt-0.5">{an.detectedIssue}</div>
                                      </div>
                                    </div>

                                    {/* Action Selector */}
                                    <div className="flex gap-2 text-xxs font-semibold">
                                      {an.severity === 'WARNING' && (
                                        <button
                                          type="button"
                                          onClick={() => handleUpdateResolution(an.id, 'chosenAction', 'APPROVE_AS_IS')}
                                          className={`px-2.5 py-1 border rounded-lg transition ${
                                            res.chosenAction === 'APPROVE_AS_IS'
                                              ? 'bg-slate-800 border-slate-600 text-emerald-400'
                                              : 'border-slate-800 text-slate-500 hover:text-slate-350'
                                          }`}
                                        >
                                          Approve As-Is
                                        </button>
                                      )}
                                      
                                      <button
                                        type="button"
                                        onClick={() => handleUpdateResolution(an.id, 'chosenAction', 'FIX_VALUE')}
                                        className={`px-2.5 py-1 border rounded-lg transition ${
                                          res.chosenAction === 'FIX_VALUE'
                                            ? 'bg-slate-800 border-slate-600 text-indigo-400'
                                            : 'border-slate-800 text-slate-500 hover:text-slate-350'
                                        }`}
                                      >
                                        Fix / Override
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => handleUpdateResolution(an.id, 'chosenAction', 'REJECT')}
                                        className={`px-2.5 py-1 border rounded-lg transition ${
                                          res.chosenAction === 'REJECT'
                                            ? 'bg-slate-850 border-rose-900/60 text-rose-400'
                                            : 'border-slate-800 text-slate-500 hover:text-slate-350'
                                        }`}
                                      >
                                        Reject Line
                                      </button>
                                    </div>
                                  </div>

                                  {/* Fix Value input fields */}
                                  {res.chosenAction === 'FIX_VALUE' && (
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-slate-900/50 border border-slate-800/80 rounded-lg text-xxs">
                                      
                                      {/* Alias Correction */}
                                      {an.type === 'ALIAS_CONFLICT' && (
                                        <div className="sm:col-span-3">
                                          <label className="block text-slate-400 font-semibold mb-1">Select / Map to Correct User</label>
                                          <select
                                            value={res.fixDetails.paid_by || ''}
                                            onChange={(e) => {
                                              handleUpdateResolution(an.id, 'paid_by', e.target.value);
                                              // also set split_with override if the alias was in the participants list
                                              if (rawData.split_with.includes(rawData.paid_by)) {
                                                const correctName = e.target.value;
                                                const updatedSplitWith = rawData.split_with.replace(rawData.paid_by, correctName);
                                                handleUpdateResolution(an.id, 'split_with', updatedSplitWith);
                                              }
                                            }}
                                            className="px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-slate-300 w-full"
                                          >
                                            <option value="">-- Choose User --</option>
                                            {allMembers.map(m => (
                                              <option key={m.user.id} value={m.user.name}>{m.user.name}</option>
                                            ))}
                                            {/* Support creatingDev or guest mappings */}
                                            {group?.memberships.map(m => m.user.name).includes('Dev') ? null : (
                                              <option value="Dev">Dev (Guest)</option>
                                            )}
                                            {group?.memberships.map(m => m.user.name).includes('Kabir') ? null : (
                                              <option value="Kabir">Kabir (Guest)</option>
                                            )}
                                          </select>
                                        </div>
                                      )}

                                      {/* Date Ambiguity Correction */}
                                      {an.type === 'AMBIGUOUS_DATE' && (
                                        <div className="sm:col-span-3">
                                          <label className="block text-slate-400 font-semibold mb-1">Select Exact Date (DD-MM-YYYY format)</label>
                                          <input
                                            type="date"
                                            value={res.fixDetails.date ? new Date(res.fixDetails.date).toISOString().split('T')[0] : ''}
                                            onChange={(e) => handleUpdateResolution(an.id, 'date', e.target.value)}
                                            className="px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-slate-300 w-full"
                                          />
                                        </div>
                                      )}

                                      {/* Split details Correction */}
                                      {an.type === 'INVALID_SPLIT_TOTAL' && (
                                        <div className="sm:col-span-3">
                                          <label className="block text-slate-400 font-semibold mb-1">Correct Split Shares (sum must equal 100%)</label>
                                          <input
                                            type="text"
                                            placeholder="e.g. Aisha 30%; Rohan 30%; Priya 20%; Meera 20%"
                                            value={res.fixDetails.split_details || ''}
                                            onChange={(e) => handleUpdateResolution(an.id, 'split_details', e.target.value)}
                                            className="px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-slate-300 w-full font-mono"
                                          />
                                        </div>
                                      )}

                                      {/* Date membership conflict Correction */}
                                      {an.type === 'DATE_MEMBERSHIP_CONFLICT' && (
                                        <div className="sm:col-span-3 space-y-2">
                                          <p className="text-slate-400 font-semibold">Membership Timeline Conflict Resolution</p>
                                          <p className="text-[10px] text-slate-500 leading-normal">
                                            The participant was not a group member on this date. You can choose to "Approve as guest" (applying allocations as-is) or map the participant list to omit them.
                                          </p>
                                          <div className="flex gap-2">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                // Approving as guest means keeping splits as is. We set the split_with back to original.
                                                handleUpdateResolution(an.id, 'split_with', rawData.split_with);
                                              }}
                                              className="px-3 py-1 bg-slate-800 hover:bg-slate-750 text-slate-300 border border-slate-700 rounded-lg"
                                            >
                                              Approve as Guest User
                                            </button>
                                            <input
                                              type="text"
                                              placeholder="Omit member, e.g. Aisha;Rohan;Priya"
                                              value={res.fixDetails.split_with || ''}
                                              onChange={(e) => handleUpdateResolution(an.id, 'split_with', e.target.value)}
                                              className="px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-slate-350 font-mono flex-1"
                                            />
                                          </div>
                                        </div>
                                      )}

                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* STEP 3: PIPELINE REPORT */}
            {importStatus === 'REPORT' && (
              <div className="space-y-6">
                <div className="flex justify-between items-center">
                  <div>
                    <h3 className="text-xl font-bold text-slate-100">Pipeline Import Report</h3>
                    <p className="text-xs text-slate-400">Final audit trace of all transactions imported and resolved during this batch.</p>
                  </div>
                  <button
                    onClick={() => {
                      setImportStatus('UPLOAD');
                      setCsvText('');
                    }}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-950 font-semibold rounded-xl text-xs shadow transition cursor-pointer"
                  >
                    Import Another File
                  </button>
                </div>

                <div className="bg-slate-900/40 border border-slate-850 rounded-2xl overflow-hidden shadow-xl">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-800 text-xxs font-bold text-slate-450 uppercase tracking-wider bg-slate-900/80">
                        <th className="px-6 py-4">Row</th>
                        <th className="px-6 py-4">Description</th>
                        <th className="px-6 py-4">Issue Type</th>
                        <th className="px-6 py-4">Severity</th>
                        <th className="px-6 py-4">Chosen Action</th>
                        <th className="px-6 py-4 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 text-xs">
                      {importReport.map((rep, idx) => (
                        <tr key={idx} className="hover:bg-slate-900/35 transition">
                          <td className="px-6 py-4 font-mono text-slate-400">{rep.rowNumber}</td>
                          <td className="px-6 py-4 font-semibold text-slate-200">{rep.description}</td>
                          <td className="px-6 py-4 text-slate-400 font-mono">{rep.type}</td>
                          <td className="px-6 py-4">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              rep.severity === 'BLOCKING' ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20' : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                            }`}>
                              {rep.severity}
                            </span>
                          </td>
                          <td className="px-6 py-4 font-medium text-slate-300">{rep.chosenAction}</td>
                          <td className="px-6 py-4 text-right">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              rep.status === 'APPLIED' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-rose-500/10 text-rose-450'
                            }`}>
                              {rep.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

          </div>
        )}

        {/* ==================================================== */}
        {/* BALANCES & P2P TAB */}
        {/* ==================================================== */}
        {activeTab === 'balances' && (
          <div className="space-y-6">
            <div>
              <h3 className="text-xl font-bold text-slate-100">Settlements & Net Balances</h3>
              <p className="text-xs text-slate-400">View overall ledger status and optimized repayment recommendations.</p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              
              {/* Balances List */}
              <div className="lg:col-span-2 space-y-6">
                
                {/* Net Balances List */}
                <div className="bg-slate-900/40 border border-slate-850 rounded-2xl p-6 shadow-xl space-y-4">
                  <h4 className="font-bold text-sm text-slate-200 flex items-center gap-2">
                    <DollarSign size={16} className="text-emerald-400" />
                    Net Credit / Debit (converted to INR)
                  </h4>

                  <div className="space-y-3">
                    {balanceSummary?.balances.map((bal) => {
                      const net = bal.netBalance;
                      return (
                        <div 
                          key={bal.userId} 
                          onClick={() => showDrillDown(bal.userId)}
                          className="flex justify-between items-center p-4 bg-slate-950/50 hover:bg-slate-900 border border-slate-850 hover:border-slate-700 rounded-xl transition cursor-pointer group"
                        >
                          <div className="space-y-0.5">
                            <span className="font-semibold text-slate-200 group-hover:text-emerald-400 transition">{bal.userName}</span>
                            <div className="text-[10px] text-slate-500 flex items-center gap-1">
                              <span>Click to trace history</span>
                              <ChevronRight size={10} />
                            </div>
                          </div>

                          <div className={`font-bold text-sm ${net > 0.01 ? 'text-emerald-400' : net < -0.01 ? 'text-rose-400' : 'text-slate-400'}`}>
                            {net > 0.01 ? `Owed: +${net.toLocaleString()} INR` : net < -0.01 ? `Owes: ${net.toLocaleString()} INR` : 'Settled'}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Drill-down Transaction Trace Log */}
                {drillDownUser && (
                  <div className="bg-slate-900/50 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4 animate-in fade-in slide-in-from-bottom-2 duration-300">
                    <div className="flex justify-between items-center">
                      <h4 className="font-bold text-sm text-slate-200">
                        Transaction Trace: {balanceSummary?.balances.find(b => b.userId === drillDownUser)?.userName}
                      </h4>
                      <button 
                        onClick={() => setDrillDownUser(null)}
                        className="text-slate-500 hover:text-slate-350 p-1 rounded-lg"
                      >
                        <X size={16} />
                      </button>
                    </div>

                    {traceLoading ? (
                      <div className="py-6 text-center text-xs text-slate-500 animate-pulse">Running trace logs...</div>
                    ) : drillDownTrace.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-500">No active transaction allocations found.</div>
                    ) : (
                      <div className="space-y-2 max-h-96 overflow-y-auto pr-2">
                        {drillDownTrace.map((item) => {
                          const net = item.netEffect;
                          return (
                            <div key={item.id} className="p-3 bg-slate-950/60 border border-slate-850 rounded-xl flex justify-between items-center text-xs font-mono">
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-2 font-sans font-medium text-slate-300">
                                  <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                    item.type === 'EXPENSE' ? 'bg-indigo-500/10 text-indigo-400' : 'bg-emerald-500/10 text-emerald-400'
                                  }`}>
                                    {item.type}
                                  </span>
                                  <span>{item.description}</span>
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  {new Date(item.date).toLocaleDateString()} | Original: {item.originalCurrency} {item.originalAmount} | Role: {item.role.toLowerCase().replace('_', ' ')}
                                </div>
                              </div>

                              <div className="text-right">
                                <div className={`font-bold ${net > 0.01 ? 'text-emerald-400' : net < -0.01 ? 'text-rose-450' : 'text-slate-400'}`}>
                                  {net > 0.01 ? `+${net.toLocaleString()}` : net.toLocaleString()} INR
                                </div>
                                <div className="text-[9px] text-slate-500 font-sans">
                                  {item.type === 'EXPENSE' 
                                    ? `Paid: ${item.userPaid} / Share: ${item.userShare.toFixed(0)}`
                                    : item.role === 'PAYER' ? 'Settled debt' : 'Cash received'
                                  }
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Debt Settlements Simplification list */}
              <div className="space-y-6">
                
                {/* Simplified repayments panel */}
                <div className="bg-slate-900/40 border border-slate-850 rounded-2xl p-6 shadow-xl space-y-4">
                  <h4 className="font-bold text-sm text-slate-200 flex items-center gap-2">
                    <RefreshCw size={16} className="text-indigo-400 animate-spin-slow" />
                    Optimized Settlements
                  </h4>

                  {balanceSummary?.settlements.length === 0 ? (
                    <div className="text-center text-xs text-slate-500 py-6">All group debts are completely settled!</div>
                  ) : (
                    <div className="space-y-2">
                      {balanceSummary?.settlements.map((set, idx) => (
                        <div key={idx} className="p-3 bg-slate-950/40 border border-slate-850 rounded-xl space-y-2 text-xs">
                          <div>
                            <span className="font-bold text-rose-400">{set.fromUserName}</span> owes{' '}
                            <span className="font-bold text-emerald-400">{set.toUserName}</span>:
                            <div className="font-mono font-bold text-slate-200 mt-1 text-sm">
                              {set.amount.toLocaleString()} INR
                            </div>
                          </div>

                          {/* Quick settle action trigger */}
                          <button
                            onClick={() => {
                              setPayPayer(set.fromUserId);
                              setPayReceiver(set.toUserId);
                              setPayAmount(set.amount.toString());
                              setPayCurrency('INR');
                              setPayDate(new Date().toISOString().split('T')[0]);
                              setPayNotes(`Settlement: ${set.fromUserName} to ${set.toUserName}`);
                              setShowPaymentModal(true);
                            }}
                            className="w-full py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xxs font-semibold transition cursor-pointer"
                          >
                            Quick Record Settlement &rarr;
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Math Explanation box */}
                <div className="bg-slate-900/30 border border-slate-850/80 rounded-2xl p-6 space-y-3 text-slate-400 leading-relaxed text-xs">
                  <h4 className="font-bold text-sm text-slate-200 flex items-center gap-2">
                    <Info size={16} className="text-amber-400" />
                    Simplification Policy
                  </h4>
                  <p>
                    Peer-to-peer debts are optimized using a greedy balance matching graph algorithm:
                  </p>
                  <ul className="list-disc pl-4 space-y-1">
                    <li>Computes net credit/debit for each user.</li>
                    <li>Groups members into debtors (owes money) and creditors (owed money).</li>
                    <li>Greedily matches largest debtors to largest creditors to minimize overall transaction counts.</li>
                  </ul>
                </div>

              </div>

            </div>
          </div>
        )}

        {/* ==================================================== */}
        {/* SETTINGS & APPROVALS TAB */}
        {/* ==================================================== */}
        {activeTab === 'settings' && (
          <div className="space-y-6">
            
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              
              {/* Approvals Queue */}
              <div className="bg-slate-900/40 border border-slate-850 rounded-2xl p-6 shadow-xl space-y-4">
                <h4 className="font-bold text-sm text-slate-200 flex items-center gap-2">
                  <ShieldAlert size={16} className="text-rose-400" />
                  Destructive Deletion Approvals Queue
                </h4>
                
                <p className="text-xxs text-slate-400 leading-normal">
                  All transaction deletions must be reviewed. The user who requested a delete CANNOT approve it. Another group member must review and approve it.
                </p>

                <div className="space-y-3">
                  {approvals.filter(a => a.status === 'PENDING').length === 0 ? (
                    <div className="text-center text-xs text-slate-500 py-6">No pending deletion approval requests.</div>
                  ) : (
                    approvals.filter(a => a.status === 'PENDING').map((app) => (
                      <div key={app.id} className="p-4 bg-slate-950/60 border border-slate-850 rounded-xl space-y-3 text-xs">
                        <div className="space-y-1">
                          <div className="flex justify-between items-center">
                            <span className="font-semibold text-slate-200">Delete {app.entityType}</span>
                            <span className="text-[10px] text-slate-500">Requested: {new Date(app.createdAt).toLocaleDateString()}</span>
                          </div>
                          <p className="text-xxs text-slate-400 leading-normal bg-slate-900 p-2 rounded-lg border border-slate-800 font-mono">
                            {app.notes}
                          </p>
                          <div className="text-xxs text-slate-550">
                            Requested by: <span className="font-semibold">{app.requestedBy?.name}</span>
                          </div>
                        </div>

                        <div className="flex gap-2 justify-end">
                          <button
                            onClick={() => handleProcessApproval(app.id, 'REJECTED')}
                            className="px-3 py-1.5 border border-slate-800 hover:border-slate-750 text-slate-400 hover:text-slate-200 rounded-lg text-xxs font-semibold transition cursor-pointer"
                          >
                            Reject
                          </button>
                          <button
                            onClick={() => handleProcessApproval(app.id, 'APPROVED')}
                            className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-600 text-slate-950 rounded-lg text-xxs font-bold transition shadow cursor-pointer"
                          >
                            Approve Deletion
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Currency Settings Panel */}
              <div className="bg-slate-900/40 border border-slate-850 rounded-2xl p-6 shadow-xl space-y-4">
                <h4 className="font-bold text-sm text-slate-200 flex items-center gap-2">
                  <DollarSign size={16} className="text-emerald-400" />
                  Configurable USD-INR Exchange Rates
                </h4>
                
                <p className="text-xxs text-slate-400 leading-normal">
                  Define the exchange rates used to normalize USD splits to the base INR balance. Updates will refresh direct and inverse rates.
                </p>

                <form onSubmit={handleUpdateExchangeRates} className="space-y-4 bg-slate-950/40 border border-slate-850 p-4 rounded-xl">
                  <div>
                    <label className="block text-xxs font-bold text-slate-450 uppercase mb-2">USD to INR Rate</label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        step="0.0001"
                        required
                        value={rateUsdToInr}
                        onChange={(e) => setRateUsdToInr(e.target.value)}
                        className="px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-200 w-full focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={updatingRates}
                        className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-950 text-xs font-bold rounded-xl shadow cursor-pointer"
                      >
                        {updatingRates ? 'Saving...' : 'Update'}
                      </button>
                    </div>
                  </div>
                </form>

                {/* Display Rates Table */}
                <div className="border border-slate-850 rounded-xl overflow-hidden text-xxs bg-slate-950/30">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-900 border-b border-slate-800 font-bold text-slate-500 uppercase tracking-wider">
                        <th className="px-4 py-2">From</th>
                        <th className="px-4 py-2">To</th>
                        <th className="px-4 py-2 text-right">Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-850 font-mono text-slate-400">
                      {rates.map((r, idx) => (
                        <tr key={idx}>
                          <td className="px-4 py-2">{r.fromCurrency}</td>
                          <td className="px-4 py-2">{r.toCurrency}</td>
                          <td className="px-4 py-2 text-right font-bold text-slate-300">{r.rate.toFixed(5)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

            </div>

            {/* Audit Trail Logs */}
            <div className="bg-slate-900/30 border border-slate-850 rounded-2xl p-6 shadow-xl space-y-4">
              <h4 className="font-bold text-sm text-slate-200">Group Security Audit Log</h4>
              
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-2">
                {auditLogs.filter(log => log.entityId === groupId || log.newValue?.includes(groupId)).map((log) => {
                  let details = log.newValue || '';
                  try {
                    const parsed = JSON.parse(log.newValue || '{}');
                    if (log.entityType === 'EXPENSE') details = `Expense: "${parsed.description}" of amount ${parsed.currency} ${parsed.amount}`;
                    else if (log.entityType === 'PAYMENT') details = `Payment of amount ${parsed.currency} ${parsed.amount}`;
                    else details = JSON.stringify(parsed);
                  } catch {}

                  return (
                    <div key={log.id} className="p-3 bg-slate-950/50 border border-slate-850 rounded-xl flex justify-between items-center text-xxs font-mono">
                      <div>
                        <span className="px-1.5 py-0.5 rounded bg-slate-850 text-slate-350 mr-2">{log.action}</span>
                        <span className="text-slate-450">{log.entityType} | {details}</span>
                      </div>
                      <div className="text-slate-550 flex items-center gap-2">
                        <span>by {log.user?.name}</span>
                        <span>{new Date(log.createdAt).toLocaleDateString()}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

          </div>
        )}

      </main>

      {/* ==================================================== */}
      {/* MANUAL EXPENSE MODAL */}
      {/* ==================================================== */}
      {showExpenseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setShowExpenseModal(false)}></div>
          <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative z-10 space-y-4 animate-in fade-in zoom-in duration-200">
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-slate-100">Add New Group Expense</h3>
              <button onClick={() => setShowExpenseModal(false)} className="text-slate-400 hover:text-slate-200 p-1 rounded"><X size={16} /></button>
            </div>

            <form onSubmit={handleCreateExpense} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <label className="block text-xxs font-semibold text-slate-400 uppercase mb-2">Description</label>
                  <input
                    type="text"
                    required
                    value={expDesc}
                    onChange={(e) => setExpDesc(e.target.value)}
                    placeholder="e.g. Groceries BigBasket"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 placeholder-slate-650 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xxs font-semibold text-slate-400 uppercase mb-2">Amount</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder="2640"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 placeholder-slate-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xxs font-semibold text-slate-400 uppercase mb-2">Currency</label>
                  <select
                    value={expCurrency}
                    onChange={(e) => setExpCurrency(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 focus:outline-none"
                  >
                    <option value="INR">INR (₹)</option>
                    <option value="USD">USD ($)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xxs font-semibold text-slate-400 uppercase mb-2">Paid By</label>
                  <select
                    value={expPaidBy}
                    onChange={(e) => setExpPaidBy(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 focus:outline-none"
                  >
                    {allMembers.map(m => (
                      <option key={m.user.id} value={m.user.id}>{m.user.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xxs font-semibold text-slate-400 uppercase mb-2">Date</label>
                  <input
                    type="date"
                    required
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 focus:outline-none"
                  />
                </div>
              </div>

              {/* Split selection widget */}
              <div className="space-y-3 border-t border-slate-800 pt-3">
                <div className="flex justify-between items-center">
                  <label className="block text-xxs font-semibold text-slate-400 uppercase">Split Method</label>
                  <select
                    value={expSplitType}
                    onChange={(e) => {
                      setExpSplitType(e.target.value);
                      // Reset split details inputs
                      setExpSplitDetails({});
                    }}
                    className="px-2 py-1 bg-slate-950 border border-slate-800 rounded-lg text-slate-200 text-xxs focus:outline-none"
                  >
                    <option value="EQUAL">Split Equally</option>
                    <option value="PERCENTAGE">Split by %</option>
                    <option value="SHARE">Split by Shares</option>
                    <option value="UNEQUAL">Split by Exact Amounts</option>
                  </select>
                </div>

                {/* Participant checkboxes & shares input */}
                <div className="space-y-2 bg-slate-950/40 p-3 rounded-xl border border-slate-850">
                  {allMembers.map((member) => {
                    const isChecked = expSplitWith.includes(member.user.id);
                    return (
                      <div key={member.user.id} className="flex items-center justify-between py-1 text-xs">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setExpSplitWith(prev => [...prev, member.user.id]);
                              } else {
                                setExpSplitWith(prev => prev.filter(id => id !== member.user.id));
                              }
                            }}
                            className="rounded bg-slate-950 border-slate-800 text-emerald-500 focus:ring-0 focus:ring-offset-0"
                          />
                          <span className="text-slate-350">{member.user.name}</span>
                        </label>

                        {/* Extra split inputs depending on type */}
                        {isChecked && expSplitType !== 'EQUAL' && (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              step="any"
                              required
                              value={expSplitDetails[member.user.id] || ''}
                              onChange={(e) => {
                                setExpSplitDetails(prev => ({
                                  ...prev,
                                  [member.user.id]: e.target.value
                                }));
                              }}
                              placeholder={
                                expSplitType === 'PERCENTAGE' ? '%' :
                                expSplitType === 'SHARE' ? 'shares' :
                                'amount'
                              }
                              className="px-2.5 py-1 bg-slate-950 border border-slate-800 rounded-lg text-slate-200 text-right w-20 text-xxs focus:outline-none"
                            />
                            <span className="text-slate-500 text-xxs">
                              {expSplitType === 'PERCENTAGE' ? '%' :
                               expSplitType === 'SHARE' ? 'share(s)' :
                               expCurrency
                              }
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex gap-2 justify-end border-t border-slate-800 pt-3">
                <button
                  type="button"
                  onClick={() => setShowExpenseModal(false)}
                  className="px-4 py-2 border border-slate-850 hover:border-slate-700 text-slate-350 rounded-xl font-semibold transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-950 font-bold rounded-xl shadow transition"
                >
                  Create Expense
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================== */}
      {/* RECORD REPAYMENT MODAL */}
      {/* ==================================================== */}
      {showPaymentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setShowPaymentModal(false)}></div>
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative z-10 space-y-4 animate-in fade-in zoom-in duration-200">
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-slate-100">Record a Repayment</h3>
              <button onClick={() => setShowPaymentModal(false)} className="text-slate-400 hover:text-slate-200 p-1 rounded"><X size={16} /></button>
            </div>

            <form onSubmit={handleCreatePayment} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xxs font-semibold text-slate-400 uppercase mb-2">From (Payer)</label>
                  <select
                    value={payPayer}
                    onChange={(e) => setPayPayer(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 focus:outline-none"
                  >
                    {allMembers.map(m => (
                      <option key={m.user.id} value={m.user.id}>{m.user.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xxs font-semibold text-slate-400 uppercase mb-2">To (Receiver)</label>
                  <select
                    value={payReceiver}
                    onChange={(e) => setPayReceiver(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 focus:outline-none"
                  >
                    {allMembers.map(m => (
                      <option key={m.user.id} value={m.user.id}>{m.user.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xxs font-semibold text-slate-400 uppercase mb-2">Amount</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    placeholder="5000"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xxs font-semibold text-slate-400 uppercase mb-2">Currency</label>
                  <select
                    value={payCurrency}
                    onChange={(e) => setPayCurrency(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 focus:outline-none"
                  >
                    <option value="INR">INR (₹)</option>
                    <option value="USD">USD ($)</option>
                  </select>
                </div>

                <div className="col-span-2">
                  <label className="block text-xxs font-semibold text-slate-400 uppercase mb-2">Date</label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 focus:outline-none"
                  />
                </div>

                <div className="col-span-2">
                  <label className="block text-xxs font-semibold text-slate-400 uppercase mb-2">Notes</label>
                  <input
                    type="text"
                    value={payNotes}
                    onChange={(e) => setPayNotes(e.target.value)}
                    placeholder="e.g. Rohan paid Aisha back"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex gap-2 justify-end border-t border-slate-800 pt-3">
                <button
                  type="button"
                  onClick={() => setShowPaymentModal(false)}
                  className="px-4 py-2 border border-slate-855 hover:border-slate-700 text-slate-350 rounded-xl font-semibold transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-950 font-bold rounded-xl shadow transition"
                >
                  Record Repayment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================== */}
      {/* TIMELINE MEMBER MODAL */}
      {/* ==================================================== */}
      {showMemberModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setShowMemberModal(false)}></div>
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative z-10 space-y-4 animate-in fade-in zoom-in duration-200">
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-slate-100">Add Member / Update Timeline</h3>
              <button onClick={() => setShowMemberModal(false)} className="text-slate-400 hover:text-slate-200 p-1 rounded"><X size={16} /></button>
            </div>

            <form onSubmit={handleAddMember} className="space-y-4 text-xs">
              <div className="space-y-3">
                <div>
                  <label className="block text-xxs font-semibold text-slate-400 uppercase mb-2">Name (e.g. Meera, Sam)</label>
                  <input
                    type="text"
                    required
                    value={memName}
                    onChange={(e) => setMemName(e.target.value)}
                    placeholder="e.g. Sam"
                    className="w-full px-3 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xxs font-semibold text-slate-400 uppercase mb-2">Email Address (Optional)</label>
                  <input
                    type="email"
                    value={memEmail}
                    onChange={(e) => setMemEmail(e.target.value)}
                    placeholder="sam@example.com"
                    className="w-full px-3 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-slate-250 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xxs font-semibold text-slate-400 uppercase mb-2">Joined Group Date</label>
                  <input
                    type="date"
                    required
                    value={memJoinedAt}
                    onChange={(e) => setMemJoinedAt(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-slate-250 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xxs font-semibold text-slate-400 uppercase mb-2">Left Group Date (Optional)</label>
                  <input
                    type="date"
                    value={memLeftAt}
                    onChange={(e) => setMemLeftAt(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-slate-250 focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-2 py-1.5">
                  <input
                    type="checkbox"
                    id="isGuest"
                    checked={memIsGuest}
                    onChange={(e) => setMemIsGuest(e.target.checked)}
                    className="rounded bg-slate-950 border-slate-855 text-emerald-500 focus:ring-0 focus:ring-offset-0"
                  />
                  <label htmlFor="isGuest" className="text-slate-350 cursor-pointer">
                    Flag as Guest User (one-off visitor)
                  </label>
                </div>
              </div>

              <div className="flex gap-2 justify-end border-t border-slate-800 pt-3">
                <button
                  type="button"
                  onClick={() => setShowMemberModal(false)}
                  className="px-4 py-2 border border-slate-855 hover:border-slate-700 text-slate-350 rounded-xl font-semibold transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-950 font-bold rounded-xl shadow transition"
                >
                  Save Member Timeline
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
