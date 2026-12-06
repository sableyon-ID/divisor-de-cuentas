import { calculateSplit } from '../calculation/split-calculator';
import { pendingParticipants, readiness, SharedBill, toBill } from './shared-bill.model';

const shared: SharedBill = {
  id: 'b1',
  code: 'abc',
  title: 'Test',
  locked: false,
  allPaid: false,
  settings: { pricesIncludeTax: true, taxRate: 19, tipRate: 0 },
  participants: [
    { id: 'ana', name: 'Ana', paid: false },
    { id: 'beto', name: 'Beto', paid: false },
  ],
  items: [
    { id: 'pizza', name: 'Pizza', unitPrice: 12000, quantity: 1 },
    { id: 'bebida', name: 'Bebida', unitPrice: 2000, quantity: 1 },
    { id: 'postre', name: 'Postre', unitPrice: 3000, quantity: 1 },
  ],
  claims: [
    { itemId: 'pizza', participantId: 'ana' },
    { itemId: 'pizza', participantId: 'beto' },
    { itemId: 'bebida', participantId: 'beto' },
  ],
  payerId: null,
  payerDetails: null,
  expectedPeople: null,
};

describe('toBill', () => {
  it('asigna cada producto a quienes lo marcaron', () => {
    const bill = toBill(shared);
    expect(bill.products.find((p) => p.id === 'pizza')?.assignedTo).toEqual(['ana', 'beto']);
    expect(bill.products.find((p) => p.id === 'bebida')?.assignedTo).toEqual(['beto']);
    expect(bill.products.find((p) => p.id === 'postre')?.assignedTo).toEqual([]);
  });

  it('divide entre todos los que marcaron el mismo producto', () => {
    const result = calculateSplit(toBill(shared));
    expect(result.people.map((p) => p.total)).toEqual([6000, 8000]);
    expect(result.unassignedAmount).toBe(3000);
  });
});

describe('pendingParticipants', () => {
  it('lista a quienes aún no pagan', () => {
    expect(pendingParticipants(shared).map((p) => p.id)).toEqual(['ana', 'beto']);
  });

  it('no incluye a quienes ya pagaron', () => {
    const bill: SharedBill = {
      ...shared,
      participants: [
        { id: 'ana', name: 'Ana', paid: true },
        { id: 'beto', name: 'Beto', paid: false },
      ],
    };
    expect(pendingParticipants(bill).map((p) => p.id)).toEqual(['beto']);
  });

  it('no incluye a quien adelantó el pago', () => {
    const bill: SharedBill = { ...shared, payerId: 'ana', payerDetails: 'Ana\n1-9' };
    expect(pendingParticipants(bill).map((p) => p.id)).toEqual(['beto']);
  });
});

describe('readiness', () => {
  it('sin número esperado nunca bloquea', () => {
    expect(readiness(shared)).toEqual({ expected: null, ready: 2, missing: 0 });
  });

  it('cuenta cuántas personas faltan por marcar productos', () => {
    expect(readiness({ ...shared, expectedPeople: 4 })).toEqual({ expected: 4, ready: 2, missing: 2 });
  });

  it('no queda negativo si hay más personas que las esperadas', () => {
    expect(readiness({ ...shared, expectedPeople: 1 }).missing).toBe(0);
  });
});
