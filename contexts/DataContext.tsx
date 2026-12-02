import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { useAuth } from './AuthContext';
import { BadgeStatus } from '../components/Badge';
import api, { SERVER_BASE_URL } from '../services/api';
import { ArchivoMuyGrandeError, BYTES_POR_MB, mensajeDeError, obtenerTamanoLocal } from '../utils/archivos';

// Límite usado si el servidor no responde /api/config (coincide con su valor base).
const LIMITE_MB_POR_DEFECTO = 20;

export type DocumentType =
  | 'Académico'
  | 'Título/Certificado'
  | 'Informe'
  | 'Acta'
  | 'Generado con IA'
  | 'Escaneado'
  | 'Otro';

export interface Evidence {
  id: string;
  docenteId: string;
  docenteName: string;
  documentType: DocumentType;
  periodo: string;
  fileName: string;
  fileUrl?: string;
  date: string;
  status: BadgeStatus;
  comment?: string;
  reviewerName?: string;
  description?: string;
  iaGenerated?: boolean;
  scanned?: boolean;
  indicatorCode?: string | null; // código CACES, p. ej. "3.1.2"
  indicatorName?: string | null;
  [key: string]: any;
}

/** Archivo elegido por el docente para reemplazar una evidencia observada. */
export interface ArchivoElegido {
  uri: string;
  name: string;
  size?: number;
}

export interface EvidenceDraft {
  docenteId: string;
  docenteName: string;
  documentType: DocumentType;
  periodo: string;
  fileName: string;
  comment?: string;
  description?: string;
  iaGenerated?: boolean;
  scanned?: boolean;
  fileUri?: string; // For FormData
  fileSize?: number; // bytes, si quien llama ya lo conoce (p. ej. DocumentPicker)
  taskId?: string; // Link to task if applicable
  indicatorCode?: string | null; // código CACES
  [key: string]: any;
}

export interface Task {
  id: string;
  docenteId: string;
  title: string;
  description: string;
  deadline: string; // ISO date
  documentType: DocumentType;
  completed: boolean;
  completedEvidenceId?: string;
}

export interface Notification {
  id: string;
  userId: string;
  title: string;
  message: string;
  date: string;
  read: boolean;
  type: 'success' | 'warning' | 'info';
  evidenceId?: string;
  taskId?: string;
}

interface DataContextData {
  evidences: Evidence[];
  notifications: Notification[];
  tasks: Task[];
  isLoading: boolean;
  unreadCount: number;
  maxFileSizeMB: number;
  uploadEvidence: (evidence: EvidenceDraft) => Promise<string>;
  corregirEvidencia: (anterior: Evidence, archivo: ArchivoElegido) => Promise<string>;
  reviewEvidence: (id: string, status: BadgeStatus, comment?: string) => Promise<void>;
  deleteEvidence: (id: string) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  completeTask: (taskId: string, evidenceId: string) => Promise<void>;
  loadData: () => Promise<void>;
  clearData: () => Promise<void>;
}

const DataContext = createContext<DataContextData>({} as DataContextData);

// Convierte fileUrl relativa (/uploads/...) a URL absoluta del servidor
const buildFullFileUrl = (fileUrl?: string | null): string | undefined => {
  if (!fileUrl) return undefined;
  if (fileUrl.startsWith('http')) return fileUrl; // Ya es absoluta
  return `${SERVER_BASE_URL}${fileUrl}`; // /uploads/file.pdf → http://server:3000/uploads/file.pdf
};

export function DataProvider({ children }: { children: React.ReactNode }) {
  const [evidences, setEvidences] = useState<Evidence[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [maxFileSizeMB, setMaxFileSizeMB] = useState(LIMITE_MB_POR_DEFECTO);
  const { user } = useAuth();

  useEffect(() => {
    if (user?.id) {
      loadData();
    } else {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setEvidences([]);
      setNotifications([]);
      setTasks([]);
      setUnreadCount(0);
    }
  }, [user?.id]);

  async function loadData() {
    try {
      setIsLoading(true);
      
      const [evidencesRes, tasksRes, notifsRes, unreadRes, configRes] = await Promise.all([
        api.get('/evidences').catch(() => ({ success: false, data: { evidences: [] } })),
        api.get('/tasks').catch(() => ({ success: false, data: { tasks: [] } })),
        api.get('/notifications').catch(() => ({ success: false, data: { notifications: [] } })),
        api.get('/notifications/unread-count').catch(() => ({ success: false, data: { count: 0 } })),
        api.get('/config').catch(() => ({ success: false, data: {} })),
      ]);

      if (configRes.success && typeof configRes.data?.maxFileSizeMB === 'number') {
        setMaxFileSizeMB(configRes.data.maxFileSizeMB);
      }

      if (evidencesRes.success) {
        const mapped = evidencesRes.data.evidences.map((e: Evidence) => ({
          ...e,
          fileUrl: buildFullFileUrl(e.fileUrl),
        }));
        setEvidences(mapped);
      }
      if (tasksRes.success) setTasks(tasksRes.data.tasks);
      if (notifsRes.success) setNotifications(notifsRes.data.notifications);
      if (unreadRes.success) setUnreadCount(unreadRes.data.count);
      
    } catch (e) {
      console.error('Failed to load data', e);
    } finally {
      setIsLoading(false);
    }
  };

  const uploadEvidence = async (evidenceData: EvidenceDraft): Promise<string> => {
    // Comprobar el peso antes de enviar, contra el límite activo del servidor.
    if (evidenceData.fileUri) {
      const tamano = typeof evidenceData.fileSize === 'number'
        ? evidenceData.fileSize
        : await obtenerTamanoLocal(evidenceData.fileUri);
      if (tamano !== null && tamano > maxFileSizeMB * BYTES_POR_MB) {
        throw new ArchivoMuyGrandeError(tamano, maxFileSizeMB);
      }
    }

    try {
      const formData = new FormData();

      formData.append('documentType', evidenceData.documentType);
      formData.append('periodo', evidenceData.periodo);
      formData.append('fileName', evidenceData.fileName);

      if (evidenceData.description) formData.append('description', evidenceData.description);
      if (evidenceData.iaGenerated) formData.append('iaGenerated', String(evidenceData.iaGenerated));
      if (evidenceData.scanned) formData.append('scanned', String(evidenceData.scanned));
      if (evidenceData.taskId) formData.append('taskId', evidenceData.taskId);
      if (evidenceData.indicatorCode) formData.append('indicatorCode', evidenceData.indicatorCode);

      if (evidenceData.fileUri) {
         const filename = evidenceData.fileUri.split('/').pop() || evidenceData.fileName;
         const match = /\.(\w+)$/.exec(filename);
         const type = match ? (match[1].toLowerCase() === 'pdf' ? 'application/pdf' : `image/${match[1]}`) : `application/pdf`;
         
         formData.append('file', {
            uri: evidenceData.fileUri,
            name: filename,
            type
         } as any);
      }

      const res = await api.post('/evidences', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      if (res.success) {
        const uploaded = {
          ...res.data.evidence,
          fileUrl: buildFullFileUrl(res.data.evidence.fileUrl),
        };
        console.log('[uploadEvidence] Backend returned evidence:', uploaded.id, 'fileUrl:', uploaded.fileUrl);
        setEvidences(prev => [uploaded, ...prev]);
        return uploaded.id;
      }
      throw new Error(res.message || 'El servidor no confirmó la entrega.');
    } catch (error) {
       console.error("Error al subir evidencia:", error);
       // El cliente HTTP rechaza con el cuerpo de la respuesta: convertirlo en un Error con su mensaje.
       throw error instanceof Error ? error : new Error(mensajeDeError(error, 'No se pudo subir el archivo.'));
    }
  };

  /**
   * Reemplaza una evidencia observada por un archivo nuevo, conservando tipo, período,
   * indicador y actividad. Sube primero y solo después borra la anterior,
   * para no perder nada si la subida falla.
   */
  const corregirEvidencia = async (anterior: Evidence, archivo: ArchivoElegido): Promise<string> => {
    const tareaVinculada = tasks.find(t => t.completedEvidenceId === anterior.id);
    const nuevaId = await uploadEvidence({
      docenteId: anterior.docenteId,
      docenteName: anterior.docenteName,
      documentType: anterior.documentType,
      periodo: anterior.periodo,
      fileName: archivo.name,
      fileUri: archivo.uri,
      fileSize: archivo.size,
      description: anterior.description,
      indicatorCode: anterior.indicatorCode ?? undefined,
      taskId: tareaVinculada?.id,
    });
    if (tareaVinculada) {
      setTasks(current => current.map(t => (t.id === tareaVinculada.id ? { ...t, completedEvidenceId: nuevaId } : t)));
    }
    await deleteEvidence(anterior.id);
    return nuevaId;
  };

  const completeTask = useCallback(async (taskId: string, evidenceId: string) => {
    try {
      const res = await api.put(`/tasks/${taskId}/complete`, { evidenceId });
      if (res.success) {
        setTasks(current => 
          current.map(t =>
            t.id === taskId ? { ...t, completed: true, completedEvidenceId: evidenceId } : t
          )
        );
      }
    } catch (error) {
       console.error("Error al completar tarea:", error);
    }
  }, []);

  const reviewEvidence = async (id: string, status: BadgeStatus, comment?: string) => {
    try {
      const res = await api.put(`/evidences/${id}/review`, { status, comment });
      if (res.success) {
         setEvidences(prev => prev.map(e => e.id === id ? res.data.evidence : e));
         loadData();
      }
    } catch (error) {
      console.error("Error revisando evidencia:", error);
    }
  };

  const deleteEvidence = async (id: string) => {
    try {
      const res = await api.delete(`/evidences/${id}`);
      if (res.success) {
         setEvidences(prev => prev.filter(e => e.id !== id));
      }
    } catch (error) {
       console.error("Error eliminando evidencia:", error);
    }
  };

  const markNotificationRead = async (id: string) => {
    try {
      const res = await api.put(`/notifications/${id}/read`);
      if (res.success) {
         setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
         setUnreadCount(prev => Math.max(0, prev - 1));
      }
    } catch (error) {
       console.error("Error marcando notif como leída:", error);
    }
  };

  const clearData = async () => {};

  return (
    <DataContext.Provider value={{
      evidences,
      notifications,
      tasks,
      isLoading,
      unreadCount,
      maxFileSizeMB,
      uploadEvidence,
      corregirEvidencia,
      reviewEvidence,
      deleteEvidence,
      markNotificationRead,
      completeTask,
      loadData,
      clearData,
    }}>
      {children}
    </DataContext.Provider>
  );
}

export function useData() {
  return useContext(DataContext);
}
