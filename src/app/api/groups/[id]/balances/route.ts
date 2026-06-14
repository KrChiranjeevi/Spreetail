import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { calculateBalances, getDrillDownTrace } from '@/lib/balance-engine';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id: groupId } = await params;
  
  // Check query parameters for drill-down trace
  const { searchParams } = new URL(request.url);
  const drillDownUserId = searchParams.get('userId');

  try {
    if (drillDownUserId) {
      const trace = await getDrillDownTrace(groupId, drillDownUserId);
      return NextResponse.json({ trace });
    }

    const balanceData = await calculateBalances(groupId);
    return NextResponse.json(balanceData);
  } catch (error: any) {
    console.error('Error calculating balances:', error);
    return NextResponse.json({ error: error.message || 'Failed to calculate balances' }, { status: 500 });
  }
}
