import { Bill, PersonItemShare, PersonSplit, Product, SplitResult } from '../models';

/**
 * Lógica pura de división de la cuenta.
 * No depende de Angular, por lo que es fácil de testear y reutilizar
 * (por ejemplo, en un backend en el futuro).
 */
export function calculateSplit(bill: Bill): SplitResult {
  const { people, products, settings } = bill;
  const taxRate = settings.taxRate / 100;
  const tipRate = settings.tipRate / 100;
  const validIds = new Set(people.map((p) => p.id));

  // Acumula por persona los productos que le corresponden
  const itemsByPerson = new Map<string, PersonItemShare[]>(people.map((p) => [p.id, []]));
  const unassignedProducts: Product[] = [];
  let unassignedAmount = 0;

  for (const product of products) {
    const lineTotal = product.unitPrice * product.quantity;
    // Se ignoran IDs de personas que ya no existen
    const owners = product.assignedTo.filter((id) => validIds.has(id));

    if (owners.length === 0) {
      unassignedProducts.push(product);
      unassignedAmount += lineTotal;
      continue;
    }

    const share = lineTotal / owners.length;
    for (const ownerId of owners) {
      itemsByPerson.get(ownerId)!.push({
        productId: product.id,
        productName: product.name,
        amount: share,
        sharedWith: owners.length,
      });
    }
  }

  // Calcula montos exactos (con decimales) por persona
  const exact = people.map((person) => {
    const items = itemsByPerson.get(person.id)!;
    const consumption = sum(items.map((i) => i.amount));

    // Si los precios incluyen IVA, se extrae el neto; si no, se agrega el IVA encima
    const net = settings.pricesIncludeTax ? consumption / (1 + taxRate) : consumption;
    const totalBeforeTip = settings.pricesIncludeTax ? consumption : consumption * (1 + taxRate);
    const tax = totalBeforeTip - net;
    // La propina se calcula sobre el total con IVA, como es costumbre en Chile
    const tip = totalBeforeTip * tipRate;

    return { person, items, consumption, net, tax, tip, total: totalBeforeTip + tip };
  });

  // Redondea los totales a pesos enteros sin perder ni sobrar pesos
  const roundedTotals = distributeRounding(exact.map((e) => e.total));

  const splits: PersonSplit[] = exact.map((e, index) => ({
    person: e.person,
    items: e.items,
    consumption: e.consumption,
    net: e.net,
    tax: e.tax,
    tip: e.tip,
    total: roundedTotals[index],
  }));

  return {
    people: splits,
    consumption: sum(splits.map((s) => s.consumption)),
    net: sum(splits.map((s) => s.net)),
    tax: sum(splits.map((s) => s.tax)),
    tip: sum(splits.map((s) => s.tip)),
    total: sum(roundedTotals),
    unassignedAmount,
    unassignedProducts,
  };
}

/**
 * Redondea una lista de montos a enteros de forma que la suma
 * de los redondeados sea igual al redondeo de la suma total
 * (método del "mayor residuo").
 *
 * Ej: [3333.33, 3333.33, 3333.33] -> [3334, 3333, 3333] (suma 10000)
 */
export function distributeRounding(values: number[]): number[] {
  const target = Math.round(sum(values));
  const floored = values.map((v) => Math.floor(v));
  let remaining = target - sum(floored);

  // Los pesos que faltan se asignan a quienes tengan mayor parte decimal
  const byRemainder = values
    .map((v, index) => ({ index, remainder: v - Math.floor(v) }))
    .sort((a, b) => b.remainder - a.remainder);

  const result = [...floored];
  for (const { index } of byRemainder) {
    if (remaining <= 0) break;
    result[index] += 1;
    remaining -= 1;
  }
  return result;
}

function sum(values: number[]): number {
  return values.reduce((acc, v) => acc + v, 0);
}
