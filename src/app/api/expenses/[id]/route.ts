import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;

  try {
    const expense = await prisma.expense.findUnique({
      where: { id },
      include: {
        paidBy: { select: { id: true, name: true } },
        allocations: {
          include: { user: { select: { id: true, name: true } } },
        },
      },
    });

    if (!expense || expense.isDeleted) {
      return NextResponse.json({ error: 'Expense not found' }, { status: 404 });
    }

    return NextResponse.json({ expense });
  } catch (error) {
    console.error('Error fetching expense:', error);
    return NextResponse.json({ error: 'Failed to fetch expense' }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;

  try {
    const expense = await prisma.expense.findUnique({
      where: { id },
    });

    if (!expense || expense.isDeleted) {
      return NextResponse.json({ error: 'Expense not found' }, { status: 404 });
    }

    // Check if there is already a pending approval for this deletion
    const existingPending = await prisma.approval.findFirst({
      where: {
        entityType: 'EXPENSE',
        entityId: id,
        action: 'DELETE',
        status: 'PENDING',
      },
    });

    if (existingPending) {
      return NextResponse.json({
        success: true,
        message: 'A deletion request is already pending in the approval queue.',
        approval: existingPending,
      });
    }

    // Create a pending approval ticket for deleting this expense
    const approval = await prisma.approval.create({
      data: {
        entityType: 'EXPENSE',
        entityId: id,
        action: 'DELETE',
        status: 'PENDING',
        requestedById: user.id,
        notes: `Delete expense: "${expense.description}" of amount ${expense.currency} ${expense.amount} on date ${expense.date.toLocaleDateString()}`,
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Deletion request submitted for approval. Destructive operations require group review.',
      approval,
    });
  } catch (error: any) {
    console.error('Error initiating deletion:', error);
    return NextResponse.json({ error: error.message || 'Failed to initiate deletion' }, { status: 500 });
  }
}
