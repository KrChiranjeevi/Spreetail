const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database...');

  // 1. Clear existing data
  await prisma.auditLog.deleteMany({});
  await prisma.anomaly.deleteMany({});
  await prisma.importRow.deleteMany({});
  await prisma.importBatch.deleteMany({});
  await prisma.approval.deleteMany({});
  await prisma.expenseAllocation.deleteMany({});
  await prisma.expense.deleteMany({});
  await prisma.payment.deleteMany({});
  await prisma.groupMembership.deleteMany({});
  await prisma.group.deleteMany({});
  await prisma.exchangeRate.deleteMany({});
  await prisma.user.deleteMany({});

  // 2. Create users
  const passwordHash = await bcrypt.hash('password123', 10);
  const usersData = [
    { name: 'Aisha', email: 'aisha@example.com' },
    { name: 'Rohan', email: 'rohan@example.com' },
    { name: 'Priya', email: 'priya@example.com' },
    { name: 'Meera', email: 'meera@example.com' },
    { name: 'Dev', email: 'dev@example.com' },
    { name: 'Sam', email: 'sam@example.com' },
    { name: 'Kabir', email: 'kabir@example.com' },
  ];

  const users = {};
  for (const u of usersData) {
    users[u.name] = await prisma.user.create({
      data: {
        name: u.name,
        email: u.email,
        passwordHash: passwordHash,
      },
    });
  }
  console.log('Users created.');

  // 3. Create Group "Sweet Home"
  const group = await prisma.group.create({
    data: {
      name: 'Sweet Home',
    },
  });
  console.log('Group "Sweet Home" created.');

  // 4. Create Group Memberships (with joined/left dates)
  // Aisha, Rohan, Priya joined Feb 1, 2026
  const feb1 = new Date('2026-02-01T00:00:00Z');
  await prisma.groupMembership.createMany({
    data: [
      { groupId: group.id, userId: users['Aisha'].id, joinedAt: feb1 },
      { groupId: group.id, userId: users['Rohan'].id, joinedAt: feb1 },
      { groupId: group.id, userId: users['Priya'].id, joinedAt: feb1 },
    ],
  });

  // Meera joined Feb 1, 2026 and left Sunday March 29, 2026
  await prisma.groupMembership.create({
    data: {
      groupId: group.id,
      userId: users['Meera'].id,
      joinedAt: feb1,
      leftAt: new Date('2026-03-29T23:59:59Z'),
    },
  });

  // Sam joined April 8, 2026
  await prisma.groupMembership.create({
    data: {
      groupId: group.id,
      userId: users['Sam'].id,
      joinedAt: new Date('2026-04-08T00:00:00Z'),
    },
  });

  console.log('Group memberships created.');

  // 5. Create Exchange Rates
  await prisma.exchangeRate.createMany({
    data: [
      { fromCurrency: 'USD', toCurrency: 'INR', rate: 83.0 },
      { fromCurrency: 'INR', toCurrency: 'USD', rate: 0.01205 }, // ~ 1/83
    ],
  });
  console.log('Exchange rates created.');

  console.log('Seeding completed successfully!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
