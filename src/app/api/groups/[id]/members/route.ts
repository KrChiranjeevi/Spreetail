import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import bcrypt from 'bcryptjs';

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
    const memberships = await prisma.groupMembership.findMany({
      where: { groupId },
      include: {
        user: { select: { id: true, name: true, email: true } },
      },
      orderBy: { joinedAt: 'asc' },
    });

    return NextResponse.json({ memberships });
  } catch (error) {
    console.error('Error fetching members:', error);
    return NextResponse.json({ error: 'Failed to fetch members' }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id: groupId } = await params;

  try {
    const body = await request.json();
    let { userId, name, email, joinedAt, leftAt, isGuest } = body;

    // If name is passed but no userId, find or create user first
    if (!userId && name) {
      const trimmedName = name.trim();
      const trimmedEmail = email ? email.trim().toLowerCase() : `${trimmedName.toLowerCase().replace(/\s+/g, '')}@example.com`;

      let dbUser = await prisma.user.findFirst({
        where: {
          name: {
            equals: trimmedName,
            mode: 'insensitive',
          },
        },
      });

      if (!dbUser) {
        // Create user with default password
        const passwordHash = await bcrypt.hash('password123', 10);
        dbUser = await prisma.user.create({
          data: {
            name: trimmedName,
            email: trimmedEmail,
            passwordHash,
          },
        });

        await prisma.auditLog.create({
          data: {
            userId: user.id,
            action: 'CREATE',
            entityType: 'USER',
            entityId: dbUser.id,
            newValue: JSON.stringify(dbUser),
          },
        });
      }

      userId = dbUser.id;
    }

    if (!userId) {
      return NextResponse.json({ error: 'User ID or Name is required' }, { status: 400 });
    }

    const parsedJoinedAt = joinedAt ? new Date(joinedAt) : new Date();
    const parsedLeftAt = leftAt ? new Date(leftAt) : null;

    // Check if membership already exists
    const existing = await prisma.groupMembership.findUnique({
      where: {
        groupId_userId: { groupId, userId },
      },
    });

    let membership;
    if (existing) {
      // Update
      membership = await prisma.groupMembership.update({
        where: { id: existing.id },
        data: {
          joinedAt: parsedJoinedAt,
          leftAt: parsedLeftAt,
          isGuest: isGuest ?? existing.isGuest,
        },
      });

      await prisma.auditLog.create({
        data: {
          userId: user.id,
          action: 'UPDATE',
          entityType: 'GROUP_MEMBERSHIP',
          entityId: membership.id,
          oldValue: JSON.stringify(existing),
          newValue: JSON.stringify(membership),
        },
      });
    } else {
      // Create
      membership = await prisma.groupMembership.create({
        data: {
          groupId,
          userId,
          joinedAt: parsedJoinedAt,
          leftAt: parsedLeftAt,
          isGuest: !!isGuest,
        },
      });

      await prisma.auditLog.create({
        data: {
          userId: user.id,
          action: 'CREATE',
          entityType: 'GROUP_MEMBERSHIP',
          entityId: membership.id,
          newValue: JSON.stringify(membership),
        },
      });
    }

    return NextResponse.json({ membership });
  } catch (error: any) {
    console.error('Error managing member:', error);
    return NextResponse.json({ error: error.message || 'Failed to manage member' }, { status: 500 });
  }
}
