import assert from 'node:assert/strict';
import { parseCSV, convertToRawRows } from '../lib/csv-parser';
import { detectRowAnomalies, normalizeName } from '../lib/anomaly-detector';
import { computePureBalances, computePureSettlements, computePureDrillDownTrace } from '../lib/balance-engine';

async function runTests() {
  console.log('====================================================');
  console.log('   RUNNING UNIT TESTS FOR SHARED EXPENSES APP');
  console.log('====================================================\n');

  // ----------------------------------------------------
  // TEST 1: CSV Parser (Escaped quotes & embedded commas)
  // ----------------------------------------------------
  try {
    console.log('🧪 Test 1: CSV Parser (Double quotes & commas)');
    const csvData = `date,description,paid_by,amount,currency,split_type,split_with,split_details,notes
01-02-2026,"Rent, electricity & swiggy",Aisha,"48,000",INR,equal,Aisha;Rohan,,clean
02-02-2026,Pizza swiggy,Rohan,1200,INR,equal,Aisha;Rohan,,
`;
    const rows = convertToRawRows(csvData);
    assert.equal(rows.length, 2, 'Should parse exactly 2 rows');
    assert.equal(rows[0].description, 'Rent, electricity & swiggy', 'Should preserve comma inside quote');
    assert.equal(rows[0].amount, '48,000', 'Should preserve comma inside amount');
    assert.equal(rows[1].description, 'Pizza swiggy');
    console.log('   ✔ Passed CSV Parser tests\n');
  } catch (err: any) {
    console.error('   ❌ Failed CSV Parser tests:', err.message);
    process.exit(1);
  }

  // ----------------------------------------------------
  // TEST 2: Anomaly Detector (Timeline, Ambiguity, Duplicate)
  // ----------------------------------------------------
  try {
    console.log('🧪 Test 2: Anomaly Detector (Business validation rules)');
    
    const mockUsers = [
      { id: 'u1', name: 'Meera' },
      { id: 'u2', name: 'Aisha' }
    ];

    const mockMemberships = [
      {
        userId: 'u1',
        userName: 'Meera',
        joinedAt: new Date('2026-02-01T00:00:00.000Z'),
        leftAt: new Date('2026-03-29T23:59:59.000Z'),
      },
      {
        userId: 'u2',
        userName: 'Aisha',
        joinedAt: new Date('2026-02-01T00:00:00.000Z'),
        leftAt: null,
      }
    ];

    // Case A: Duplicate expense row
    const rowDuplicate = {
      rowNumber: 2,
      date: '10-02-2026',
      description: 'Swiggy Dinner',
      paid_by: 'Aisha',
      amount: '2000',
      currency: 'INR',
      split_type: 'equal',
      split_with: 'Aisha;Meera',
      split_details: '',
      notes: ''
    };

    const rowOriginal = {
      rowNumber: 1,
      date: '10-02-2026',
      description: 'Swiggy Dinner',
      paid_by: 'Aisha',
      amount: '2000',
      currency: 'INR',
      split_type: 'equal',
      split_with: 'Aisha;Meera',
      split_details: '',
      notes: ''
    };

    const context1 = {
      existingUsers: mockUsers,
      memberships: mockMemberships,
      allRawRows: [rowOriginal, rowDuplicate]
    };

    const anomalies1 = detectRowAnomalies(rowDuplicate, context1);
    assert.ok(anomalies1.some(a => a.type === 'DUPLICATE_ROW'), 'Should detect duplicate Swiggy Dinner row');
    assert.equal(anomalies1.find(a => a.type === 'DUPLICATE_ROW')?.severity, 'WARNING');

    // Case B: Membership Date Conflict (Meera left March 29, expense on April 2)
    const rowTimelineConflict = {
      rowNumber: 3,
      date: '02-04-2026',
      description: 'April groceries',
      paid_by: 'Aisha',
      amount: '3000',
      currency: 'INR',
      split_type: 'equal',
      split_with: 'Aisha;Meera',
      split_details: '',
      notes: ''
    };
    
    const context2 = {
      existingUsers: mockUsers,
      memberships: mockMemberships,
      allRawRows: [rowTimelineConflict]
    };

    const anomalies2 = detectRowAnomalies(rowTimelineConflict, context2);
    assert.ok(anomalies2.some(a => a.type === 'DATE_MEMBERSHIP_CONFLICT'), 'Should detect Meera is no longer a member');
    assert.equal(anomalies2.find(a => a.type === 'DATE_MEMBERSHIP_CONFLICT')?.severity, 'BLOCKING');

    // Case C: Date Ambiguity (Day and Month <= 12)
    const rowAmbiguousDate = {
      rowNumber: 4,
      date: '04-05-2026', // April 5 or May 4
      description: 'House rent',
      paid_by: 'Aisha',
      amount: '48000',
      currency: 'INR',
      split_type: 'equal',
      split_with: 'Aisha',
      split_details: '',
      notes: ''
    };

    const context3 = {
      existingUsers: mockUsers,
      memberships: mockMemberships,
      allRawRows: [rowAmbiguousDate]
    };

    const anomalies3 = detectRowAnomalies(rowAmbiguousDate, context3);
    assert.ok(anomalies3.some(a => a.type === 'AMBIGUOUS_DATE'), 'Should detect ambiguous date format');
    assert.equal(anomalies3.find(a => a.type === 'AMBIGUOUS_DATE')?.severity, 'BLOCKING');

    console.log('   ✔ Passed Anomaly Detector tests\n');
  } catch (err: any) {
    console.error('   ❌ Failed Anomaly Detector tests:', err.stack || err.message);
    process.exit(1);
  }

  // ----------------------------------------------------
  // TEST 3: Balance Engine (Direct splits & P2P Simplification)
  // ----------------------------------------------------
  try {
    console.log('🧪 Test 3: Balance Engine (Debt calculation and simplification)');

    // Mock direct balances
    const mockUsers = [
      { id: 'aisha', name: 'Aisha' },
      { id: 'rohan', name: 'Rohan' },
      { id: 'priya', name: 'Priya' }
    ];

    const mockExpenses: any[] = [
      // Aisha paid 6000, split equally between Aisha, Rohan, Priya.
      // Aisha paid: 6000. Share: Aisha 2000, Rohan 2000, Priya 2000.
      // Net effects: Aisha +4000, Rohan -2000, Priya -2000.
      {
        id: 'e1',
        paidById: 'aisha',
        amount: 6000,
        currency: 'INR',
        allocations: [
          { userId: 'aisha', shareAmount: 2000 },
          { userId: 'rohan', shareAmount: 2000 },
          { userId: 'priya', shareAmount: 2000 }
        ]
      }
    ];

    const mockPayments: any[] = [
      // Rohan paid 3000 to Priya (Repayment)
      // Rohan net effect +3000, Priya net effect -3000.
      {
        id: 'p1',
        payerId: 'rohan',
        receiverId: 'priya',
        amount: 3000,
        currency: 'INR'
      }
    ];

    // Compute net balances
    const balances = computePureBalances(mockUsers, mockExpenses, mockPayments, 80.0);
    
    const aishaBal = balances.find(b => b.userId === 'aisha')?.netBalance ?? 0;
    const rohanBal = balances.find(b => b.userId === 'rohan')?.netBalance ?? 0;
    const priyaBal = balances.find(b => b.userId === 'priya')?.netBalance ?? 0;

    // Aisha: paid 6000, share 2000 = +4000
    assert.equal(aishaBal, 4000);
    // Rohan: share -2000, paid payment +3000 = +1000
    assert.equal(rohanBal, 1000);
    // Priya: share -2000, received payment -3000 = -5000
    assert.equal(priyaBal, -5000);

    // Run greedy P2P Simplification
    // Aisha: +4000 (Creditor)
    // Rohan: +1000 (Creditor)
    // Priya: -5000 (Debtor)
    // Simplified settlements should be:
    // Priya pays Aisha 4000
    // Priya pays Rohan 1000
    const settlements = computePureSettlements(balances);
    assert.equal(settlements.length, 2);
    
    const set1 = settlements.find(s => s.toUserId === 'aisha');
    const set2 = settlements.find(s => s.toUserId === 'rohan');
    
    assert.equal(set1?.fromUserId, 'priya');
    assert.equal(set1?.amount, 4000);
    assert.equal(set2?.fromUserId, 'priya');
    assert.equal(set2?.amount, 1000);

    console.log('   ✔ Passed Balance Engine calculations & simplification');

    // ----------------------------------------------------
    // TEST 4: Drill-down trace lineage
    // ----------------------------------------------------
    console.log('🧪 Test 4: Drill-down trace log trace');
    const trace = computePureDrillDownTrace('rohan', mockExpenses, mockPayments, 80.0);
    
    // Rohan has 2 transactions: e1 (Expense, share 2000) and p1 (Payment, paid 3000)
    assert.equal(trace.length, 2);
    const traceExp = trace.find(t => t.type === 'EXPENSE');
    const tracePay = trace.find(t => t.type === 'PAYMENT');
    
    assert.equal(traceExp?.netEffect, -2000);
    assert.equal(tracePay?.netEffect, 3000);
    
    const totalTrace = trace.reduce((sum, t) => sum + t.netEffect, 0);
    assert.equal(totalTrace, 1000, 'Sum of trace net effects must equal net balance');

    console.log('   ✔ Passed Drill-down trace tests\n');
  } catch (err: any) {
    console.error('   ❌ Failed Balance Engine tests:', err.stack || err.message);
    process.exit(1);
  }

  console.log('====================================================');
  console.log('   🎉 ALL UNIT TESTS PASSED SUCCESSFULLY! 100% OK');
  console.log('====================================================');
}

runTests();
