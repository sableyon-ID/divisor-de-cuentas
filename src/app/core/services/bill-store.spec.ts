import { TestBed } from '@angular/core/testing';
import { BillStore } from './bill-store';

describe('BillStore', () => {
  let store: BillStore;

  beforeEach(() => {
    localStorage.clear();
    store = TestBed.inject(BillStore);
  });

  it('al eliminar una persona la quita de los productos', () => {
    store.addPerson('Ana');
    store.addProduct('Pizza', 10000);
    const personId = store.people()[0].id;
    const productId = store.products()[0].id;

    store.toggleAssignment(productId, personId);
    expect(store.products()[0].assignedTo).toEqual([personId]);

    store.removePerson(personId);
    expect(store.products()[0].assignedTo).toEqual([]);
  });

  it('"Todos" asigna y desasigna a todas las personas', () => {
    store.addPerson('Ana');
    store.addPerson('Beto');
    store.addProduct('Bebida', 3000);
    const productId = store.products()[0].id;

    store.toggleAssignAll(productId);
    expect(store.products()[0].assignedTo.length).toBe(2);

    store.toggleAssignAll(productId);
    expect(store.products()[0].assignedTo.length).toBe(0);
  });

  it('guarda el estado en localStorage', () => {
    store.addPerson('Ana');
    TestBed.tick();
    expect(localStorage.getItem('divisor-de-cuentas:bill')).toContain('Ana');
  });
});
