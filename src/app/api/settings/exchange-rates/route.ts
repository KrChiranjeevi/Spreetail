import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const rates = await prisma.exchangeRate.findMany({
      orderBy: { fromCurrency: 'asc' },
    });
    return NextResponse.json({ rates });
  } catch (error) {
    console.error('Error fetching exchange rates:', error);
    return NextResponse.json({ error: 'Failed to fetch exchange rates' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { fromCurrency, toCurrency, rate } = await request.json();

    if (!fromCurrency || !toCurrency || rate === undefined) {
      return NextResponse.json({ error: 'fromCurrency, toCurrency, and rate are required' }, { status: 400 });
    }

    const parsedRate = parseFloat(rate);
    if (isNaN(parsedRate) || parsedRate <= 0) {
      return NextResponse.json({ error: 'Rate must be a positive number' }, { status: 400 });
    }

    const fromUpper = fromCurrency.toUpperCase().trim();
    const toUpper = toCurrency.toUpperCase().trim();

    // Upsert exchange rate
    const rateRecord = await prisma.exchangeRate.upsert({
      where: {
        fromCurrency_toCurrency: {
          fromCurrency: fromUpper,
          toCurrency: toUpper,
        },
      },
      update: {
        rate: parsedRate,
      },
      create: {
        fromCurrency: fromUpper,
        toCurrency: toUpper,
        rate: parsedRate,
      },
    });

    // Also automatically update the inverse rate to keep math consistent
    const inverseRate = 1.0 / parsedRate;
    await prisma.exchangeRate.upsert({
      where: {
        fromCurrency_toCurrency: {
          fromCurrency: toUpper,
          toCurrency: fromUpper,
        },
      },
      update: {
        rate: inverseRate,
      },
      create: {
        fromCurrency: toUpper,
        toCurrency: fromUpper,
        rate: inverseRate,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'UPDATE',
        entityType: 'EXCHANGE_RATE',
        entityId: rateRecord.id,
        newValue: JSON.stringify({ fromUpper, toUpper, rate: parsedRate }),
      },
    });

    return NextResponse.json({ success: true, rate: rateRecord });
  } catch (error: any) {
    console.error('Error updating exchange rate:', error);
    return NextResponse.json({ error: error.message || 'Failed to update exchange rate' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { fromCurrency, toCurrency } = await request.json();

    if (!fromCurrency || !toCurrency) {
      return NextResponse.json({ error: 'fromCurrency and toCurrency are required' }, { status: 400 });
    }

    const fromUpper = fromCurrency.toUpperCase().trim();
    const toUpper = toCurrency.toUpperCase().trim();

    // Delete both normal and inverse rate
    await prisma.exchangeRate.deleteMany({
      where: {
        OR: [
          { fromCurrency: fromUpper, toCurrency: toUpper },
          { fromCurrency: toUpper, toCurrency: fromUpper }
        ]
      }
    });

    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'DELETE',
        entityType: 'EXCHANGE_RATE',
        entityId: `${fromUpper}_${toUpper}`,
        newValue: JSON.stringify({ fromUpper, toUpper }),
      },
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting exchange rate:', error);
    return NextResponse.json({ error: error.message || 'Failed to delete exchange rate' }, { status: 500 });
  }
}
