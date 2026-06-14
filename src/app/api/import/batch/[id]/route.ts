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

  const { id: batchId } = await params;

  try {
    const batch = await prisma.importBatch.findUnique({
      where: { id: batchId },
      include: {
        rows: {
          include: {
            anomalies: true,
          },
          orderBy: { rowNumber: 'asc' },
        },
      },
    });

    if (!batch) {
      return NextResponse.json({ error: 'Import batch not found' }, { status: 404 });
    }

    return NextResponse.json({ batch });
  } catch (error) {
    console.error('Error fetching import batch:', error);
    return NextResponse.json({ error: 'Failed to fetch import batch' }, { status: 500 });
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

  const { id: batchId } = await params;

  try {
    const { resolutions } = await request.json(); // Array of { anomalyId, chosenAction, fixDetails }

    if (!resolutions || !Array.isArray(resolutions)) {
      return NextResponse.json({ error: 'Resolutions array is required' }, { status: 400 });
    }

    for (const res of resolutions) {
      const { anomalyId, chosenAction, fixDetails } = res;

      const anomaly = await prisma.anomaly.findUnique({
        where: { id: anomalyId },
        include: { row: true },
      });

      if (!anomaly) continue;

      // Update anomaly status and resolution
      await prisma.anomaly.update({
        where: { id: anomalyId },
        data: {
          status: 'RESOLVED',
          chosenAction,
          fixDetails: fixDetails ? JSON.stringify(fixDetails) : null,
          resolvedById: user.id,
          resolvedAt: new Date(),
        },
      });

      // Update the parent row status
      const rowId = anomaly.rowId;
      
      // Check if all anomalies for this row are resolved
      const remainingPending = await prisma.anomaly.count({
        where: {
          rowId,
          status: 'PENDING',
        },
      });

      if (remainingPending === 0) {
        // If any of the anomalies chose REJECT, the row is rejected
        const rejectedAnomalyCount = await prisma.anomaly.count({
          where: {
            rowId,
            chosenAction: 'REJECT',
          },
        });

        const rowStatus = rejectedAnomalyCount > 0 ? 'REJECTED' : 'ANOMALY_FIXED';
        await prisma.importRow.update({
          where: { id: rowId },
          data: { status: rowStatus },
        });
      }
    }

    // Check if the whole batch can move to APPROVED
    // A batch is APPROVED when there are no more PENDING anomalies on any of its rows
    const pendingAnomaliesCount = await prisma.anomaly.count({
      where: {
        row: { batchId },
        status: 'PENDING',
      },
    });

    if (pendingAnomaliesCount === 0) {
      await prisma.importBatch.update({
        where: { id: batchId },
        data: { status: 'APPROVED' },
      });
    }

    // Return the updated batch
    const updatedBatch = await prisma.importBatch.findUnique({
      where: { id: batchId },
      include: {
        rows: {
          include: { anomalies: true },
          orderBy: { rowNumber: 'asc' },
        },
      },
    });

    return NextResponse.json({ success: true, batch: updatedBatch });
  } catch (error: any) {
    console.error('Error resolving anomalies:', error);
    return NextResponse.json({ error: error.message || 'Failed to resolve anomalies' }, { status: 500 });
  }
}
