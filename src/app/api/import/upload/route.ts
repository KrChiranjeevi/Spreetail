import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { convertToRawRows } from '@/lib/csv-parser';
import { detectRowAnomalies } from '@/lib/anomaly-detector';

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { groupId, csvText, fileName } = await request.json();

    if (!groupId || !csvText) {
      return NextResponse.json({ error: 'Group ID and CSV text are required' }, { status: 400 });
    }

    const group = await prisma.group.findUnique({
      where: { id: groupId },
    });

    if (!group) {
      return NextResponse.json({ error: 'Group not found' }, { status: 404 });
    }

    // 1. Convert CSV to Raw Rows
    const rawRows = convertToRawRows(csvText);
    if (rawRows.length === 0) {
      return NextResponse.json({ error: 'CSV is empty or invalid' }, { status: 400 });
    }

    // 2. Create Import Batch in UPLOADED state
    const batch = await prisma.importBatch.create({
      data: {
        groupId,
        fileName: fileName || 'expenses_export.csv',
        status: 'UPLOADED',
        importedById: user.id,
      },
    });

    // 3. Fetch context for anomaly detector
    const existingUsers = await prisma.user.findMany({
      select: { id: true, name: true },
    });

    const memberships = await prisma.groupMembership.findMany({
      where: { groupId },
      include: { user: true },
    });

    const context = {
      existingUsers,
      memberships: memberships.map(m => ({
        userId: m.userId,
        userName: m.user.name,
        joinedAt: m.joinedAt,
        leftAt: m.leftAt,
      })),
      allRawRows: rawRows,
    };

    // 4. Save rows and detect anomalies
    let hasAnomalies = false;
    let totalAnomalies = 0;

    for (const rawRow of rawRows) {
      // Create import row record
      const dbRow = await prisma.importRow.create({
        data: {
          batchId: batch.id,
          rowNumber: rawRow.rowNumber,
          rawData: JSON.stringify(rawRow),
          status: 'PENDING',
        },
      });

      // Detect anomalies
      const detected = detectRowAnomalies(rawRow, context);
      
      if (detected.length > 0) {
        hasAnomalies = true;
        totalAnomalies += detected.length;

        // Save anomalies
        for (const anomaly of detected) {
          await prisma.anomaly.create({
            data: {
              rowId: dbRow.id,
              type: anomaly.type,
              severity: anomaly.severity,
              detectedIssue: anomaly.detectedIssue,
              status: 'PENDING',
            },
          });
        }

        await prisma.importRow.update({
          where: { id: dbRow.id },
          data: { status: 'ANOMALY_PENDING' },
        });
      } else {
        await prisma.importRow.update({
          where: { id: dbRow.id },
          data: { status: 'VALIDATED' },
        });
      }
    }

    // 5. Update batch status
    const finalStatus = hasAnomalies ? 'REVIEW_PENDING' : 'APPROVED';
    const updatedBatch = await prisma.importBatch.update({
      where: { id: batch.id },
      data: { status: finalStatus },
    });

    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'IMPORT',
        entityType: 'IMPORT_BATCH',
        entityId: batch.id,
        newValue: JSON.stringify({
          batchId: batch.id,
          status: finalStatus,
          totalRows: rawRows.length,
          totalAnomalies,
        }),
      },
    });

    return NextResponse.json({
      success: true,
      batchId: batch.id,
      status: finalStatus,
      totalRows: rawRows.length,
      totalAnomalies,
    });
  } catch (error: any) {
    console.error('Import upload error:', error);
    return NextResponse.json({ error: error.message || 'Failed to upload CSV' }, { status: 500 });
  }
}
