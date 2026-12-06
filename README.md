# Divisor de Cuentas

Aplicación web para dividir los gastos de una boleta entre varias personas:
asignar cada producto a quien lo consumió (o compartirlo), aplicar IVA y propina,
y ver cuánto paga cada uno. Los datos se guardan en `localStorage`.

## Comandos

```bash
npm install      # instalar dependencias
npm start        # servidor de desarrollo en http://localhost:4200
npm test         # tests unitarios (Vitest)
npm run build    # build de producción en dist/
```

## Estructura

```
src/app/
├── core/
│   ├── models/            # Person, Product, Bill, SplitResult
│   ├── calculation/       # split-calculator.ts: lógica pura de división (+ tests)
│   └── services/
│       ├── bill-store.ts    # estado central con signals
│       └── bill-storage.ts  # persistencia en localStorage
├── features/
│   ├── people/            # agregar / quitar personas
│   ├── products/          # productos de la boleta y asignación
│   ├── settings/          # IVA y propina
│   └── summary/           # resumen por persona y totales
└── shared/
    ├── pipes/clp.pipe.ts  # formato de pesos chilenos
    └── utils/id.ts
```

## Reglas de cálculo

- Un producto compartido se divide en partes iguales entre sus asignados.
- **IVA incluido** (por defecto): el neto se extrae del precio. **IVA no incluido**: se suma encima.
- La propina se calcula sobre el total con IVA.
- Los totales se redondean a pesos enteros con el método del mayor residuo,
  así la suma por persona siempre cuadra con el total de la cuenta.

## Ejecutable para Windows

```bash
npm run package:exe
```

Genera `release/DivisorDeCuentas.exe` (incluye Node y la app, no necesita nada instalado).
Al abrirlo levanta un servidor local en `http://localhost:4321` y abre el navegador.
Cierra la ventana negra para detener la app. Si lo abres de nuevo mientras ya está
corriendo, solo abre el navegador.

Los datos quedan en el `localStorage` del navegador para `localhost:4321`.
El código del lanzador está en `launcher/`. Sin generar el .exe, `npm run start:local`
hace lo mismo usando la carpeta `dist/`.
