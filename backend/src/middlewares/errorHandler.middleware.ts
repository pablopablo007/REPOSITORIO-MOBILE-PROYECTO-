import { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { MAX_FILE_SIZE_MB } from './upload.middleware';

export const errorHandler = (
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
): void => {
  // Errores de subida de archivos: responder con un mensaje que el docente entienda.
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({
        success: false,
        message: `El archivo supera el límite de ${MAX_FILE_SIZE_MB} MB.`,
      });
      return;
    }
    res.status(400).json({ success: false, message: 'No se pudo procesar el archivo enviado.' });
    return;
  }

  if (err.message?.startsWith('Tipo de archivo no permitido')) {
    res.status(400).json({ success: false, message: err.message });
    return;
  }

  console.error('❌ Error:', err.message);
  console.error(err.stack);

  res.status(500).json({
    success: false,
    message: process.env.NODE_ENV === 'development' ? err.message : 'Error interno del servidor',
  });
};
