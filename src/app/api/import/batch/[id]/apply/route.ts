import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { parseCSVDate, isRowPayment, normalizeName } from '@/lib/anomaly-detector';
import { getExchangeRate } from '@/lib/balance-engine';

interface ImportReportRow {
  rowNumber: number;
  description: string;
  type: string;
  severity: string;
  detectedIssue: string;
  chosenAction: string;
  status: 'APPLIED' | 'REJECTED';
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
    const batch = await prisma.importBatch.findUnique({
      where: { id: batchId },
      include: {
        rows: {
          include: {
            anomalies: true,
          },
        },
      },
    });

    if (!batch) {
      return NextResponse.json({ error: 'Import batch not found' }, { status: 404 });
    }

    if (batch.status === 'COMPLETED') {
      return NextResponse.json({ error: 'Batch has already been applied' }, { status: 400 });
    }

    // 1. Verify there are no pending anomalies
    const pendingCount = await prisma.anomaly.count({
      where: {
        row: { batchId },
        status: 'PENDING',
      },
    });

    if (pendingCount > 0) {
      return NextResponse.json({ error: 'Cannot apply batch with pending anomalies. Please resolve all anomalies first.' }, { status: 400 });
    }

    // 2. Pre-fetch database users to map names
    const dbUsers = await prisma.user.findMany();
    const userMap = new Map(dbUsers.map(u => [normalizeName(u.name), u]));

    // Helper to get user by name (case-insensitive)
    const findUserByName = (name: string): any => {
      const norm = normalizeName(name);
      return userMap.get(norm);
    };

    // 3. Verify exchange rates for any row that has USD (if group base is INR)
    // In our app, we support USD and INR. Let's check if there is an exchange rate.
    // If USD is used and exchange rate is missing, block!
    const needsUsdRate = batch.rows.some(row => {
      if (row.status === 'REJECTED') return false;
      const raw = JSON.parse(row.rawData);
      
      // Check if original or fixed currency is USD
      let currency = raw.currency;
      const anomalies = row.anomalies;
      anomalies.forEach(an => {
        if (an.status === 'RESOLVED' && an.chosenAction === 'FIX_VALUE' && an.fixDetails) {
          const fixes = JSON.parse(an.fixDetails);
          if (fixes.currency) currency = fixes.currency;
        }
      });

      return currency && currency.toUpperCase() === 'USD';
    });

    if (needsUsdRate) {
      try {
        await getExchangeRate('USD', 'INR');
        await getExchangeRate('INR', 'USD');
      } catch (err) {
        return NextResponse.json({
          error: 'Exchange rate policy violation: Missing exchange rate for USD. Please add the USD-INR rate in settings first.',
          code: 'MISSING_EXCHANGE_RATE'
        }, { status: 400 });
      }
    }

    const reportRows: ImportReportRow[] = [];
    const appliedExpenses: string[] = [];
    const appliedPayments: string[] = [];

    // 4. Process each row
    for (const dbRow of batch.rows) {
      if (dbRow.status === 'REJECTED') {
        const raw = JSON.parse(dbRow.rawData);
        
        // Add to report
        dbRow.anomalies.forEach(an => {
          reportRows.push({
            rowNumber: dbRow.rowNumber,
            description: raw.description,
            type: an.type,
            severity: an.severity,
            detectedIssue: an.detectedIssue,
            chosenAction: an.chosenAction || 'REJECT',
            status: 'REJECTED',
          });
        });

        if (dbRow.anomalies.length === 0) {
          reportRows.push({
            rowNumber: dbRow.rowNumber,
            description: raw.description,
            type: 'USER_REJECTED',
            severity: 'WARNING',
            detectedIssue: 'Row was rejected by user.',
            chosenAction: 'REJECT',
            status: 'REJECTED',
          });
        }
        
        await prisma.importRow.update({
          where: { id: dbRow.id },
          data: { status: 'REJECTED' },
        });
        
        continue;
      }

      // Merge fixes into raw data
      const raw = JSON.parse(dbRow.rawData);
      const anomalies = dbRow.anomalies;
      
      let paidByName = raw.paid_by;
      let amountStr = raw.amount;
      let currency = raw.currency;
      let dateStr = raw.date;
      let splitType = raw.split_type;
      let splitWith = raw.split_with;
      let splitDetails = raw.split_details;
      let notes = raw.notes;

      anomalies.forEach(an => {
        if (an.status === 'RESOLVED' && an.chosenAction === 'FIX_VALUE' && an.fixDetails) {
          const fixes = JSON.parse(an.fixDetails);
          if (fixes.paid_by) paidByName = fixes.paid_by;
          if (fixes.amount) amountStr = fixes.amount;
          if (fixes.currency) currency = fixes.currency;
          if (fixes.date) dateStr = fixes.date;
          if (fixes.split_type !== undefined) splitType = fixes.split_type;
          if (fixes.split_with !== undefined) splitWith = fixes.split_with;
          if (fixes.split_details !== undefined) splitDetails = fixes.split_details;
        }

        // Add anomaly to report
        reportRows.push({
          rowNumber: dbRow.rowNumber,
          description: raw.description,
          type: an.type,
          severity: an.severity,
          detectedIssue: an.detectedIssue,
          chosenAction: an.chosenAction || 'APPROVE_AS_IS',
          status: 'APPLIED',
        });
      });

      // Parse fields
      const finalAmount = parseFloat(amountStr.toString().replace(/,/g, ''));
      const finalDate = parseCSVDate(dateStr).date || new Date();
      const finalCurrency = currency.toUpperCase();
      const finalSplitType = splitType ? splitType.toUpperCase() : 'EQUAL';

      // Find user records
      const payerUser = findUserByName(paidByName);
      if (!payerUser) {
        throw new Error(`Fatal: Payer "${paidByName}" not found in database for Row ${dbRow.rowNumber}.`);
      }

      // Check if it should be imported as a Payment/Repayment
      const isPayment = isRowPayment({
        rowNumber: dbRow.rowNumber,
        date: dateStr,
        description: raw.description,
        paid_by: paidByName,
        amount: amountStr,
        currency,
        split_type: splitType,
        split_with: splitWith,
        split_details: splitDetails,
        notes,
      });

      if (isPayment) {
        // Find single receiver
        const receiverName = splitWith.trim();
        const receiverUser = findUserByName(receiverName);
        if (!receiverUser) {
          throw new Error(`Fatal: Receiver "${receiverName}" not found in database for Row ${dbRow.rowNumber}.`);
        }

        const payment = await prisma.payment.create({
          data: {
            groupId: batch.groupId,
            payerId: payerUser.id,
            receiverId: receiverUser.id,
            amount: finalAmount,
            currency: finalCurrency,
            date: finalDate,
            notes: raw.description,
          },
        });

        appliedPayments.push(payment.id);

        await prisma.importRow.update({
          where: { id: dbRow.id },
          data: {
            status: 'APPLIED',
            processedPaymentId: payment.id,
          },
        });

        await prisma.auditLog.create({
          data: {
            userId: user.id,
            action: 'CREATE',
            entityType: 'PAYMENT',
            entityId: payment.id,
            newValue: JSON.stringify(payment),
          },
        });
      } else {
        // Import as Expense
        const participantNames = splitWith.split(';').map((p: string) => p.trim()).filter((p: string) => p !== '');
        const participantUsers = participantNames.map((pName: string) => {
          const pUser = findUserByName(pName);
          if (!pUser) {
            throw new Error(`Fatal: Participant "${pName}" not found in database for Row ${dbRow.rowNumber}.`);
          }
          return pUser;
        });

        // Calculate allocations
        const allocations: { userId: string; shareAmount: number; shareDetails: number }[] = [];

        if (finalSplitType === 'EQUAL') {
          const share = finalAmount / participantUsers.length;
          participantUsers.forEach((pu: any) => {
            allocations.push({
              userId: pu.id,
              shareAmount: share,
              shareDetails: 1.0,
            });
          });
        } else if (finalSplitType === 'PERCENTAGE') {
          // Parse split details: Aisha 30%; Rohan 30%
          const pctMap = new Map<string, number>();
          const detailsParts = splitDetails.split(';').map((d: string) => d.trim()).filter((d: string) => d !== '');
          detailsParts.forEach((part: string) => {
            const numMatch = part.match(/[\d.]+/);
            const nameMatch = part.match(/^[a-zA-Z\s]+/);
            if (numMatch && nameMatch) {
              const pctName = normalizeName(nameMatch[0]);
              const pctVal = parseFloat(numMatch[0]);
              pctMap.set(pctName, pctVal);
            }
          });

          participantUsers.forEach((pu: any) => {
            const pct = pctMap.get(normalizeName(pu.name)) || 0;
            const share = finalAmount * (pct / 100);
            allocations.push({
              userId: pu.id,
              shareAmount: share,
              shareDetails: pct,
            });
          });
        } else if (finalSplitType === 'SHARE') {
          // Parse: Aisha 2; Rohan 1
          const shareMap = new Map<string, number>();
          const detailsParts = splitDetails.split(';').map((d: string) => d.trim()).filter((d: string) => d !== '');
          let totalShares = 0;
          detailsParts.forEach((part: string) => {
            const numMatch = part.match(/[\d.]+/);
            const nameMatch = part.match(/^[a-zA-Z\s]+/);
            if (numMatch && nameMatch) {
              const shareName = normalizeName(nameMatch[0]);
              const shareVal = parseFloat(numMatch[0]);
              shareMap.set(shareName, shareVal);
              totalShares += shareVal;
            }
          });

          participantUsers.forEach((pu: any) => {
            const shares = shareMap.get(normalizeName(pu.name)) || 0;
            const share = totalShares > 0 ? finalAmount * (shares / totalShares) : 0;
            allocations.push({
              userId: pu.id,
              shareAmount: share,
              shareDetails: shares,
            });
          });
        } else if (finalSplitType === 'UNEQUAL') {
          // Parse: Rohan 700; Priya 400
          const amtMap = new Map<string, number>();
          const detailsParts = splitDetails.split(';').map((d: string) => d.trim()).filter((d: string) => d !== '');
          detailsParts.forEach((part: string) => {
            const numMatch = part.match(/[\d.]+/);
            const nameMatch = part.match(/^[a-zA-Z\s]+/);
            if (numMatch && nameMatch) {
              const amtName = normalizeName(nameMatch[0]);
              const amtVal = parseFloat(numMatch[0]);
              amtMap.set(amtName, amtVal);
            }
          });

          participantUsers.forEach((pu: any) => {
            const share = amtMap.get(normalizeName(pu.name)) || 0;
            allocations.push({
              userId: pu.id,
              shareAmount: share,
              shareDetails: share,
            });
          });
        }

        // Create the Expense
        const expense = await prisma.expense.create({
          data: {
            groupId: batch.groupId,
            description: raw.description,
            amount: finalAmount,
            currency: finalCurrency,
            paidById: payerUser.id,
            date: finalDate,
            splitType: finalSplitType,
            notes,
            allocations: {
              create: allocations.map(a => ({
                userId: a.userId,
                shareAmount: a.shareAmount,
                shareDetails: a.shareDetails,
              })),
            },
          },
        });

        appliedExpenses.push(expense.id);

        await prisma.importRow.update({
          where: { id: dbRow.id },
          data: {
            status: 'APPLIED',
            processedExpenseId: expense.id,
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
      }
    }

    // 5. Save the report and mark Completed
    const completedBatch = await prisma.importBatch.update({
      where: { id: batch.id },
      data: {
        status: 'COMPLETED',
        reportJson: JSON.stringify(reportRows),
      },
    });

    return NextResponse.json({
      success: true,
      batch: completedBatch,
      report: reportRows,
      appliedExpensesCount: appliedExpenses.length,
      appliedPaymentsCount: appliedPayments.length,
    });
  } catch (error: any) {
    console.error('Error applying import batch:', error);
    return NextResponse.json({ error: error.message || 'Failed to apply import batch' }, { status: 500 });
  }
}
