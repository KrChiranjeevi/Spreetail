import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const groupId = searchParams.get('groupId');

  if (!groupId) {
    return NextResponse.json({ error: 'Group ID is required' }, { status: 400 });
  }

  try {
    const expenses = await prisma.expense.findMany({
      where: {
        groupId,
        isDeleted: false,
      },
      include: {
        paidBy: { select: { id: true, name: true } },
        allocations: {
          include: { user: { select: { id: true, name: true } } },
        },
      },
      orderBy: { date: 'desc' },
    });

    return NextResponse.json({ expenses });
  } catch (error) {
    console.error('Error fetching expenses:', error);
    return NextResponse.json({ error: 'Failed to fetch expenses' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { groupId, description, amount, currency, paidById, date, splitType, allocations } = body;

    // Validate inputs
    if (!groupId || !description || !amount || !currency || !paidById || !date || !splitType || !allocations) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const parsedAmount = parseFloat(amount);
    const parsedDate = new Date(date);

    // Create the expense and its allocations in a transaction
    const expense = await prisma.expense.create({
      data: {
        groupId,
        description,
        amount: parsedAmount,
        currency,
        paidById,
        date: parsedDate,
        splitType,
        allocations: {
          create: allocations.map((a: any) => ({
            userId: a.userId,
            shareAmount: parseFloat(a.shareAmount),
            shareDetails: parseFloat(a.shareDetails),
          })),
        },
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'CREATE',
        entityType: 'EXPENSE',
        entityId: expense.id,
        newValue: JSON.stringify(expense),
      },
    });

    return NextResponse.json({ expense });
  } catch (error: any) {
    console.error('Error creating expense:', error);
    return NextResponse.json({ error: error.message || 'Failed to create expense' }, { status: 500 });
  }
}
