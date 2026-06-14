import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const approvals = await prisma.approval.findMany({
      include: {
        requestedBy: { select: { id: true, name: true, email: true } },
        actedBy: { select: { id: true, name: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({ approvals });
  } catch (error) {
    console.error('Error fetching approvals:', error);
    return NextResponse.json({ error: 'Failed to fetch approvals' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { approvalId, actionStatus, notes } = await request.json();

    if (!approvalId || !actionStatus) {
      return NextResponse.json({ error: 'Approval ID and action status are required' }, { status: 400 });
    }

    if (actionStatus !== 'APPROVED' && actionStatus !== 'REJECTED') {
      return NextResponse.json({ error: 'Invalid action status' }, { status: 400 });
    }

    // Fetch approval
    const approval = await prisma.approval.findUnique({
      where: { id: approvalId },
    });

    if (!approval) {
      return NextResponse.json({ error: 'Approval request not found' }, { status: 404 });
    }

    if (approval.status !== 'PENDING') {
      return NextResponse.json({ error: 'This request has already been processed' }, { status: 400 });
    }

    // Enforce that requester cannot approve their own request
    if (approval.requestedById === user.id && actionStatus === 'APPROVED') {
      return NextResponse.json({
        error: 'Security Policy Violation: You cannot approve your own destructive change request. Another group member must review and approve it.'
      }, { status: 403 });
    }

    // Process approval
    if (actionStatus === 'APPROVED') {
      if (approval.entityType === 'EXPENSE') {
        // Soft delete expense
        const existing = await prisma.expense.findUnique({
          where: { id: approval.entityId },
        });

        if (existing) {
          await prisma.expense.update({
            where: { id: approval.entityId },
            data: {
              isDeleted: true,
              deletedAt: new Date(),
            },
          });

          await prisma.auditLog.create({
            data: {
              userId: user.id,
              action: 'DELETE',
              entityType: 'EXPENSE',
              entityId: approval.entityId,
              oldValue: JSON.stringify(existing),
              newValue: JSON.stringify({ ...existing, isDeleted: true }),
            },
          });
        }
      } else if (approval.entityType === 'PAYMENT') {
        // Soft delete payment
        const existing = await prisma.payment.findUnique({
          where: { id: approval.entityId },
        });

        if (existing) {
          await prisma.payment.update({
            where: { id: approval.entityId },
            data: {
              isDeleted: true,
              deletedAt: new Date(),
            },
          });

          await prisma.auditLog.create({
            data: {
              userId: user.id,
              action: 'DELETE',
              entityType: 'PAYMENT',
              entityId: approval.entityId,
              oldValue: JSON.stringify(existing),
              newValue: JSON.stringify({ ...existing, isDeleted: true }),
            },
          });
        }
      }
    }

    // Update approval record
    const updatedApproval = await prisma.approval.update({
      where: { id: approvalId },
      data: {
        status: actionStatus,
        actedById: user.id,
        actedAt: new Date(),
        notes: notes || approval.notes,
      },
    });

    return NextResponse.json({ success: true, approval: updatedApproval });
  } catch (error: any) {
    console.error('Error processing approval:', error);
    return NextResponse.json({ error: error.message || 'Failed to process approval' }, { status: 500 });
  }
}
