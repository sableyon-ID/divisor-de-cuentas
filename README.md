# Divisor de Cuentas

Aplicación web para dividir los gastos de una boleta entre varias personas.
El creador ingresa los productos y comparte un link; cada persona entra, escribe su nombre
y marca lo que consumió. Si varias personas marcan el mismo producto, se divide entre ellas.
Se aplica IVA y propina y todos ven el resumen en tiempo real.

Los datos se guardan en [Supabase](https://supabase.com) (PostgreSQL + tiempo real).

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
│   ├── config/supabase.config.ts  # URL y clave pública de Supabase
│   ├── models/                    # Person, Product, Bill, SharedBill, SplitResult
│   ├── calculation/               # split-calculator.ts: lógica pura de división (+ tests)
│   └── services/
│       ├── bill-repository.ts     # único acceso a Supabase
│       └── local-identity.ts      # recuerda en este navegador quién eres en cada cuenta
├── features/
│   ├── home/                      # crear cuenta y cuentas recientes
│   └── bill/                      # página de la cuenta compartida (/#/c/:codigo)
│       ├── shared-bill-store.ts   # estado de la cuenta + tiempo real
│       └── components/            # compartir, unirse, productos, personas, configuración, resumen
└── shared/pipes/clp.pipe.ts       # formato de pesos chilenos
supabase/schema.sql                # tablas, seguridad y funciones de la base de datos
```

## Configurar Supabase

1. Crear un proyecto en https://supabase.com (plan gratis).
2. En **SQL Editor** pegar y ejecutar `supabase/schema.sql`.
3. Copiar la **Project URL** y la **Publishable key** (Project Settings > API Keys)
   en `src/app/core/config/supabase.config.ts`. Ambas son públicas por diseño.

## Permisos

- **Creador:** su navegador guarda un token secreto que permite editar productos, IVA,
  propina, quitar personas y cerrar la cuenta. Puede abrirla en otro dispositivo con el
  "link de administrador".
- **Invitados:** se unen con su nombre (sin cuenta) y marcan o desmarcan productos.
- Toda escritura pasa por funciones de la base de datos que validan estos permisos.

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
