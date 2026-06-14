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
    const payment = await prisma.payment.findUnique({
      where: { id },
      include: {
        payer: { select: { id: true, name: true } },
        receiver: { select: { id: true, name: true } },
      },
    });

    if (!payment || payment.isDeleted) {
      return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
    }

    return NextResponse.json({ payment });
  } catch (error) {
    console.error('Error fetching payment:', error);
    return NextResponse.json({ error: 'Failed to fetch payment' }, { status: 500 });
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
    const payment = await prisma.payment.findUnique({
      where: { id },
    });

    if (!payment || payment.isDeleted) {
      return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
    }

    // Check if there is already a pending approval for this deletion
    const existingPending = await prisma.approval.findFirst({
      where: {
        entityType: 'PAYMENT',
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

    // Create a pending approval ticket for deleting this payment
    const approval = await prisma.approval.create({
      data: {
        entityType: 'PAYMENT',
        entityId: id,
        action: 'DELETE',
        status: 'PENDING',
        requestedById: user.id,
        notes: `Delete payment: Rohan paid Aisha back of amount ${payment.currency} ${payment.amount} on date ${payment.date.toLocaleDateString()}`,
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
