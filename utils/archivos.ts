import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';

export const BYTES_POR_MB = 1024 * 1024;

/** "23,4 MB" o "850 KB", con coma decimal. */
export const formatearTamano = (bytes: number) => {
  if (bytes >= BYTES_POR_MB) return `${(bytes / BYTES_POR_MB).toFixed(1).replace('.', ',')} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
};

/** Tamaño de un archivo local en bytes, o null si no se puede saber (por ejemplo en web). */
export const obtenerTamanoLocal = async (uri?: string): Promise<number | null> => {
  if (!uri || Platform.OS === 'web') return null;
  try {
    const info = await FileSystem.getInfoAsync(uri);
    return info.exists && typeof (info as { size?: number }).size === 'number'
      ? (info as { size: number }).size
      : null;
  } catch {
    return null;
  }
};

/** Error que la app muestra tal cual cuando un archivo supera el límite del servidor. */
export class ArchivoMuyGrandeError extends Error {
  constructor(public tamanoBytes: number, public limiteMB: number) {
    super(
      `El archivo pesa ${formatearTamano(tamanoBytes)} y el límite es ${limiteMB} MB. ` +
        'Reduce su tamaño o divídelo en varias partes antes de subirlo.'
    );
    this.name = 'ArchivoMuyGrandeError';
  }
}

/** Mensaje legible de cualquier error de subida (Error, respuesta del servidor o desconocido). */
export const mensajeDeError = (err: unknown, porDefecto = 'Intenta nuevamente.') => {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === 'object' && 'message' in err && typeof (err as any).message === 'string') {
    return (err as any).message as string;
  }
  return porDefecto;
};
