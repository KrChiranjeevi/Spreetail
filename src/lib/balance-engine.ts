import { prisma } from './db';

export interface UserBalanceSummary {
  userId: string;
  userName: string;
  netBalance: number; // Positive means they are owed, negative means they owe
}

export interface PeerSettlement {
  fromUserId: string;
  fromUserName: string;
  toUserId: string;
  toUserName: string;
  amount: number;
}

export interface DrillDownItem {
  id: string;
  date: Date;
  description: string;
  type: 'EXPENSE' | 'PAYMENT';
  originalAmount: number;
  originalCurrency: string;
  convertedAmount: number; // normalized to base currency (INR)
  role: 'PAYER' | 'PARTICIPANT' | 'RECEIVER' | 'PAYER_AND_PARTICIPANT';
  userPaid: number;         // amount user paid out
  userShare: number;        // amount user is responsible for
  netEffect: number;        // userPaid - userShare (positive means credit, negative means debit)
}

// Helper to get exchange rate
export async function getExchangeRate(from: string, to: string): Promise<number> {
  if (from === to) return 1.0;
  
  const rateRecord = await prisma.exchangeRate.findUnique({
    where: {
      fromCurrency_toCurrency: {
        fromCurrency: from.toUpperCase(),
        toCurrency: to.toUpperCase(),
      },
    },
  });

  if (!rateRecord) {
    throw new Error(`Missing exchange rate from ${from} to ${to}`);
  }

  return rateRecord.rate;
}

// Pure conversion function
export function convertToINR(amount: number, currency: string, usdToInrRate: number): number {
  if (currency.toUpperCase() === 'INR') return amount;
  if (currency.toUpperCase() === 'USD') return amount * usdToInrRate;
  return amount; // default fallback
}

// Pure math function to compute net balances in INR
export function computePureBalances(
  users: { id: string; name: string }[],
  expenses: any[],
  payments: any[],
  usdToInr: number
): UserBalanceSummary[] {
  const allUserIds = new Set<string>(users.map(u => u.id));
  expenses.forEach(e => {
    allUserIds.add(e.paidById);
    e.allocations?.forEach((a: any) => allUserIds.add(a.userId));
  });
  payments.forEach(p => {
    allUserIds.add(p.payerId);
    allUserIds.add(p.receiverId);
  });

  const userNames = new Map<string, string>();
  users.forEach(u => userNames.set(u.id, u.name));

  const netBalances: Record<string, number> = {};
  allUserIds.forEach(id => {
    netBalances[id] = 0;
  });

  // Process Expenses
  expenses.forEach(e => {
    const inrPaid = convertToINR(e.amount, e.currency, usdToInr);
    // Add credit to payer
    if (netBalances[e.paidById] !== undefined) {
      netBalances[e.paidById] += inrPaid;
    }

    // Subtract debit from participants
    e.allocations?.forEach((a: any) => {
      const inrShare = convertToINR(a.shareAmount, e.currency, usdToInr);
      if (netBalances[a.userId] !== undefined) {
        netBalances[a.userId] -= inrShare;
      }
    });
  });

  // Process Payments (repayments/settlements)
  payments.forEach(p => {
    const inrAmount = convertToINR(p.amount, p.currency, usdToInr);
    if (netBalances[p.payerId] !== undefined) {
      netBalances[p.payerId] += inrAmount;
    }
    if (netBalances[p.receiverId] !== undefined) {
      netBalances[p.receiverId] -= inrAmount;
    }
  });

  // Create balance summaries
  return Array.from(allUserIds).map(id => ({
    userId: id,
    userName: userNames.get(id) || 'Unknown User',
    netBalance: Math.round(netBalances[id] * 100) / 100, // round to 2 decimal places
  })).sort((a, b) => b.netBalance - a.netBalance); // Sort creditors first
}

// Pure math function to simplify debts greedily
export function computePureSettlements(
  balances: UserBalanceSummary[]
): PeerSettlement[] {
  const settlements: PeerSettlement[] = [];
  
  const debtors = balances
    .map(b => ({ id: b.userId, name: b.userName, balance: b.netBalance }))
    .filter(x => x.balance < -0.01)
    .sort((a, b) => a.balance - b.balance); // Sorted descending by how much they owe (most negative first)

  const creditors = balances
    .map(b => ({ id: b.userId, name: b.userName, balance: b.netBalance }))
    .filter(x => x.balance > 0.01)
    .sort((a, b) => b.balance - a.balance); // Sorted descending by how much they are owed (most positive first)

  let dIndex = 0;
  let cIndex = 0;

  while (dIndex < debtors.length && cIndex < creditors.length) {
    const debtor = debtors[dIndex];
    const creditor = creditors[cIndex];

    const oweAmount = -debtor.balance;
    const creditAmount = creditor.balance;

    const settledAmount = Math.min(oweAmount, creditAmount);

    if (settledAmount > 0.01) {
      settlements.push({
        fromUserId: debtor.id,
        fromUserName: debtor.name,
        toUserId: creditor.id,
        toUserName: creditor.name,
        amount: Math.round(settledAmount * 100) / 100,
      });
    }

    debtor.balance += settledAmount;
    creditor.balance -= settledAmount;

    if (Math.abs(debtor.balance) < 0.01) {
      dIndex++;
    }
    if (Math.abs(creditor.balance) < 0.01) {
      cIndex++;
    }
  }

  return settlements;
}

// Pure math function to build drill-down trace
export function computePureDrillDownTrace(
  userId: string,
  expenses: any[],
  payments: any[],
  usdToInr: number
): DrillDownItem[] {
  const trace: DrillDownItem[] = [];

  expenses.forEach(e => {
    const inrPaidTotal = convertToINR(e.amount, e.currency, usdToInr);
    const userAllocation = e.allocations?.find((a: any) => a.userId === userId);
    
    const isPayer = e.paidById === userId;
    const isParticipant = !!userAllocation;

    if (!isPayer && !isParticipant) return;

    let role: DrillDownItem['role'] = 'PARTICIPANT';
    if (isPayer && isParticipant) {
      role = 'PAYER_AND_PARTICIPANT';
    } else if (isPayer) {
      role = 'PAYER';
    }

    const userPaid = isPayer ? e.amount : 0;
    const userShare = isParticipant ? userAllocation.shareAmount : 0;

    const userPaidInr = isPayer ? inrPaidTotal : 0;
    const userShareInr = isParticipant ? convertToINR(userAllocation.shareAmount, e.currency, usdToInr) : 0;

    trace.push({
      id: e.id,
      date: new Date(e.date),
      description: e.description,
      type: 'EXPENSE',
      originalAmount: e.amount,
      originalCurrency: e.currency,
      convertedAmount: inrPaidTotal,
      role,
      userPaid,
      userShare,
      netEffect: Math.round((userPaidInr - userShareInr) * 100) / 100,
    });
  });

  payments.forEach(p => {
    const inrAmount = convertToINR(p.amount, p.currency, usdToInr);
    const isPayer = p.payerId === userId;
    const isReceiver = p.receiverId === userId;

    if (!isPayer && !isReceiver) return;

    trace.push({
      id: p.id,
      date: new Date(p.date),
      description: p.notes || `Repayment between ${p.payerId} and ${p.receiverId}`,
      type: 'PAYMENT',
      originalAmount: p.amount,
      originalCurrency: p.currency,
      convertedAmount: inrAmount,
      role: isPayer ? 'PAYER' : 'RECEIVER',
      userPaid: isPayer ? p.amount : 0,
      userShare: isPayer ? 0 : p.amount,
      netEffect: Math.round((isPayer ? inrAmount : -inrAmount) * 100) / 100,
    });
  });

  // Sort chronologically
  return trace.sort((a, b) => a.date.getTime() - b.date.getTime());
}

// DB-coupled functions (API endpoints target these)
export async function calculateBalances(groupId: string) {
  // 1. Fetch group members
  const memberships = await prisma.groupMembership.findMany({
    where: { groupId },
    include: { user: true },
  });

  const members = memberships.map(m => m.user);
  const memberObjList = members.map(m => ({ id: m.id, name: m.name }));

  // 2. Fetch all active (non-deleted) expenses and allocations
  const expenses = await prisma.expense.findMany({
    where: { groupId, isDeleted: false },
    include: {
      allocations: {
        include: { user: true },
      },
    },
  });

  // 3. Fetch all active (non-deleted) payments
  const payments = await prisma.payment.findMany({
    where: { groupId, isDeleted: false },
  });

  // 4. Load exchange rates
  const usdToInr = await getExchangeRate('USD', 'INR').catch(() => 83.0);

  // 5. Delegate to pure logic
  const summaries = computePureBalances(memberObjList, expenses, payments, usdToInr);
  const settlements = computePureSettlements(summaries);

  return {
    balances: summaries,
    settlements,
  };
}

export async function getDrillDownTrace(groupId: string, userId: string): Promise<DrillDownItem[]> {
  const usdToInr = await getExchangeRate('USD', 'INR').catch(() => 83.0);

  // Fetch active expenses
  const expenses = await prisma.expense.findMany({
    where: {
      groupId,
      isDeleted: false,
      OR: [
        { paidById: userId },
        { allocations: { some: { userId } } },
      ],
    },
    include: {
      allocations: true,
    },
  });

  // Fetch active payments
  const payments = await prisma.payment.findMany({
    where: {
      groupId,
      isDeleted: false,
      OR: [
        { payerId: userId },
        { receiverId: userId },
      ],
    },
  });

  return computePureDrillDownTrace(userId, expenses, payments, usdToInr);
}
