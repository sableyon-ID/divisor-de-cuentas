import { Bill, Person, Product } from '../models';
import { calculateSplit, distributeRounding } from './split-calculator';

const ana: Person = { id: 'a', name: 'Ana' };
const beto: Person = { id: 'b', name: 'Beto' };
const caro: Person = { id: 'c', name: 'Caro' };

function product(id: string, unitPrice: number, assignedTo: string[], quantity = 1): Product {
  return { id, name: `Producto ${id}`, unitPrice, quantity, assignedTo };
}

function bill(products: Product[], overrides: Partial<Bill['settings']> = {}): Bill {
  return {
    people: [ana, beto, caro],
    products,
    settings: { pricesIncludeTax: true, taxRate: 19, tipRate: 0, ...overrides },
  };
}

describe('calculateSplit', () => {
  it('asigna cada producto a su dueño', () => {
    const result = calculateSplit(bill([product('1', 5000, ['a']), product('2', 3000, ['b'])]));
    expect(result.people.map((p) => p.total)).toEqual([5000, 3000, 0]);
    expect(result.total).toBe(8000);
  });

  it('multiplica precio por cantidad', () => {
    const result = calculateSplit(bill([product('1', 1500, ['a'], 4)]));
    expect(result.people[0].total).toBe(6000);
  });

  it('divide productos compartidos en partes iguales', () => {
    const result = calculateSplit(bill([product('1', 9000, ['a', 'b', 'c'])]));
    expect(result.people.map((p) => p.total)).toEqual([3000, 3000, 3000]);
    expect(result.people[0].items[0].sharedWith).toBe(3);
  });

  it('extrae el IVA cuando los precios lo incluyen', () => {
    const result = calculateSplit(bill([product('1', 11900, ['a'])]));
    expect(result.net).toBeCloseTo(10000);
    expect(result.tax).toBeCloseTo(1900);
    expect(result.total).toBe(11900);
  });

  it('agrega el IVA cuando los precios son netos', () => {
    const result = calculateSplit(bill([product('1', 10000, ['a'])], { pricesIncludeTax: false }));
    expect(result.tax).toBeCloseTo(1900);
    expect(result.total).toBe(11900);
  });

  it('calcula la propina sobre el total con IVA', () => {
    const result = calculateSplit(bill([product('1', 10000, ['a'])], { tipRate: 10 }));
    expect(result.tip).toBeCloseTo(1000);
    expect(result.total).toBe(11000);
  });

  it('el total por persona cuadra con el total de la cuenta al redondear', () => {
    const result = calculateSplit(bill([product('1', 10000, ['a', 'b', 'c'])], { tipRate: 10 }));
    const totals = result.people.map((p) => p.total);
    expect(totals.reduce((a, b) => a + b, 0)).toBe(11000);
    expect(totals.every((t) => Number.isInteger(t))).toBe(true);
  });

  it('reporta productos sin asignar sin cobrarlos a nadie', () => {
    const result = calculateSplit(bill([product('1', 4000, []), product('2', 2000, ['a'])]));
    expect(result.unassignedAmount).toBe(4000);
    expect(result.unassignedProducts.map((p) => p.id)).toEqual(['1']);
    expect(result.total).toBe(2000);
  });

  it('ignora personas eliminadas en la asignación', () => {
    const result = calculateSplit(bill([product('1', 6000, ['a', 'eliminada'])]));
    expect(result.people[0].total).toBe(6000);
  });
});

describe('distributeRounding', () => {
  it('reparte los pesos sobrantes sin descuadrar la suma', () => {
    expect(distributeRounding([3333.33, 3333.33, 3333.34])).toEqual([3333, 3333, 3334]);
    expect(distributeRounding([10000 / 3, 10000 / 3, 10000 / 3]).reduce((a, b) => a + b)).toBe(
      10000,
    );
  });

  it('mantiene valores enteros sin cambios', () => {
    expect(distributeRounding([1000, 2000])).toEqual([1000, 2000]);
  });
});
