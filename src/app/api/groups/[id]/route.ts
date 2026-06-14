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

  const { id: groupId } = await params;

  try {
    // Verify user is member of this group
    const membership = await prisma.groupMembership.findUnique({
      where: {
        groupId_userId: { groupId, userId: user.id },
      },
    });

    if (!membership) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const group = await prisma.group.findUnique({
      where: { id: groupId },
      include: {
        memberships: {
          include: {
            user: { select: { id: true, name: true, email: true } },
          },
          orderBy: { joinedAt: 'asc' },
        },
        expenses: {
          where: { isDeleted: false },
          include: {
            paidBy: { select: { id: true, name: true } },
            allocations: {
              include: { user: { select: { id: true, name: true } } },
            },
          },
          orderBy: { date: 'desc' },
        },
        payments: {
          where: { isDeleted: false },
          include: {
            payer: { select: { id: true, name: true } },
            receiver: { select: { id: true, name: true } },
          },
          orderBy: { date: 'desc' },
        },
      },
    });

    return NextResponse.json({ group });
  } catch (error) {
    console.error('Error fetching group detail:', error);
    return NextResponse.json({ error: 'Failed to fetch group details' }, { status: 500 });
  }
}
