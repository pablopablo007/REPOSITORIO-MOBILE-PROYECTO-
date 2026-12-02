// Períodos académicos: ciclo + año, generados a partir de la fecha actual
// para que la lista no quede desactualizada cada año.
//
// Supuesto: el año tiene dos ciclos (Ciclo 1: enero–junio, Ciclo 2: julio–diciembre).
// Si el instituto usa otros ciclos, basta con ajustar CICLOS y cicloDeMes.

export const CICLOS = [1, 2] as const;
export type Ciclo = (typeof CICLOS)[number];

const AÑOS_HACIA_ATRAS = 2;

export const cicloDeMes = (mes0: number): Ciclo => (mes0 < 6 ? 1 : 2);

export const formatearPeriodo = (ciclo: Ciclo, año: number) => `Ciclo ${ciclo} · ${año}`;

/** Período en curso, por ejemplo "Ciclo 2 · 2026". */
export const periodoActual = (hoy: Date = new Date()) =>
  formatearPeriodo(cicloDeMes(hoy.getMonth()), hoy.getFullYear());

/** Opciones del selector, de la más reciente a la más antigua, empezando por el ciclo en curso. */
export const opcionesDePeriodo = (hoy: Date = new Date()) => {
  const año = hoy.getFullYear();
  const cicloActual = cicloDeMes(hoy.getMonth());
  const opciones: { label: string; value: string }[] = [];

  for (let a = año; a >= año - AÑOS_HACIA_ATRAS; a--) {
    for (const c of [...CICLOS].reverse()) {
      if (a === año && c > cicloActual) continue; // no ofrecer ciclos futuros
      const valor = formatearPeriodo(c, a);
      opciones.push({ label: valor, value: valor });
    }
  }
  return opciones;
};
