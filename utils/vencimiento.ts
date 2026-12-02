// Texto y color del plazo de una actividad, compartido por Inicio y Actividades.

export type NivelVencimiento = 'vencida' | 'urgente' | 'proxima' | 'holgada';

export interface Vencimiento {
  dias: number; // negativo si ya venció
  nivel: NivelVencimiento;
  texto: string;
  color: string;
  emoji: string;
}

const MS_POR_DIA = 1000 * 60 * 60 * 24;

/** Días de calendario entre hoy y la fecha límite (0 = vence hoy, negativo = vencida). */
export const diasHastaVencimiento = (deadline: string, hoy: Date = new Date()): number => {
  const limite = new Date(deadline);
  const inicioHoy = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()).getTime();
  const inicioLimite = new Date(limite.getFullYear(), limite.getMonth(), limite.getDate()).getTime();
  return Math.round((inicioLimite - inicioHoy) / MS_POR_DIA);
};

const plural = (n: number) => (n === 1 ? 'día' : 'días');

export const describirVencimiento = (deadline: string, hoy: Date = new Date()): Vencimiento => {
  const dias = diasHastaVencimiento(deadline, hoy);

  if (dias < 0) {
    const n = Math.abs(dias);
    return { dias, nivel: 'vencida', texto: `Vencida hace ${n} ${plural(n)}`, color: '#b91c1c', emoji: '⛔' };
  }
  if (dias === 0) return { dias, nivel: 'urgente', texto: 'Vence hoy', color: '#dc2626', emoji: '🔴' };
  if (dias === 1) return { dias, nivel: 'urgente', texto: 'Vence mañana', color: '#dc2626', emoji: '🔴' };
  if (dias <= 3) return { dias, nivel: 'urgente', texto: `Vence en ${dias} días`, color: '#dc2626', emoji: '🔴' };
  if (dias <= 7) return { dias, nivel: 'proxima', texto: `Vence en ${dias} días`, color: '#d97706', emoji: '🟡' };
  return { dias, nivel: 'holgada', texto: `Vence en ${dias} días`, color: '#2563eb', emoji: '🔵' };
};
