import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Modal, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Evidence, Task, useData } from '../../contexts/DataContext';
import * as DocumentPicker from 'expo-document-picker';
import Toast from 'react-native-toast-message';
import { Badge } from '../../components/Badge';
import { describirVencimiento, Vencimiento } from '../../utils/vencimiento';
import { periodoActual } from '../../utils/periodos';
import { ArchivoMuyGrandeError, mensajeDeError } from '../../utils/archivos';

type Pestana = 'pendientes' | 'completadas';

const NAVY = '#1e2d4a';

// Fondo suave para cada nivel de urgencia
const FONDO_URGENCIA: Record<Vencimiento['nivel'], string> = {
  vencida: '#fee2e2',
  urgente: '#fee2e2',
  proxima: '#fef3c7',
  holgada: '#dbeafe',
};

// Las tareas llegan con el tipo interno del servidor ("ACTA"); se muestra el nombre legible.
const TIPO_LEGIBLE: Record<string, string> = {
  ACADEMICO: 'Académico',
  TITULO: 'Título o certificado',
  INFORME: 'Informe',
  ACTA: 'Acta',
  GENERADO_IA: 'Generado con IA',
  ESCANEADO: 'Escaneado',
  OTRO: 'Otro',
};
const tipoLegible = (tipo: string) => TIPO_LEGIBLE[tipo] ?? tipo;

const fechaCorta = (iso: string) =>
  new Date(iso).toLocaleDateString('es-EC', { day: 'numeric', month: 'short' });

const fechaLarga = (iso: string) => {
  const s = new Date(iso).toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** Número grande y etiquetas del cuadrito de días de cada tarjeta. */
const cuadroDias = (v: Vencimiento) => {
  if (v.nivel === 'vencida') return { arriba: 'Atraso', numero: String(Math.abs(v.dias)), abajo: Math.abs(v.dias) === 1 ? 'día' : 'días' };
  if (v.dias === 0) return { arriba: 'Vence', numero: 'Hoy', abajo: '' };
  return { arriba: 'Faltan', numero: String(v.dias), abajo: v.dias === 1 ? 'día' : 'días' };
};

export default function ActividadesScreen() {
  const { tasks, uploadEvidence, completeTask, evidences } = useData();
  const router = useRouter();

  const [pestana, setPestana] = useState<Pestana>('pendientes');
  const [tareaAbierta, setTareaAbierta] = useState<Task | null>(null);

  const pendingTasks = useMemo(
    () => tasks.filter(t => !t.completed).sort((a, b) => new Date(a.deadline).getTime() - new Date(b.deadline).getTime()),
    [tasks]
  );
  const completedTasks = useMemo(
    () => tasks.filter(t => t.completed).sort((a, b) => new Date(b.deadline).getTime() - new Date(a.deadline).getTime()),
    [tasks]
  );
  const vencidas = pendingTasks.filter(t => describirVencimiento(t.deadline).nivel === 'vencida').length;
  const total = tasks.length;
  const avance = total === 0 ? 0 : completedTasks.length / total;

  const evidenciaDe = (task: Task): Evidence | undefined =>
    task.completedEvidenceId ? evidences.find(e => e.id === task.completedEvidenceId) : undefined;

  const handleSubirDirecto = async (task: Task) => {
    setTareaAbierta(null);
    try {
      const result = await DocumentPicker.getDocumentAsync();
      if (!result.canceled && result.assets.length > 0) {
        const file = result.assets[0];
        const evidenceId = await uploadEvidence({
          docenteId: '1',
          docenteName: 'Prof. Pablo Mora', // Este es un placeholder
          documentType: task.documentType,
          periodo: periodoActual(),
          fileName: file.name,
          fileUri: file.uri,
          fileSize: file.size,
          description: `Subido para: ${task.title}`,
        });
        await completeTask(task.id, evidenceId);
        Toast.show({ type: 'success', text1: '¡Entregado!', text2: task.title });
      }
    } catch (err) {
      if (err instanceof ArchivoMuyGrandeError) {
        Alert.alert('Archivo demasiado grande', err.message);
        return;
      }
      Toast.show({ type: 'error', text1: 'No se pudo subir el archivo', text2: mensajeDeError(err) });
    }
  };

  const handleEscanear = (task: Task) => {
    setTareaAbierta(null);
    router.push({ pathname: '/escaner', params: { taskId: task.id } });
  };

  const abrirArchivo = (evidencia: Evidence) => {
    setTareaAbierta(null);
    router.push({ pathname: '/(docente)/detalle-archivo', params: { id: evidencia.id } });
  };

  // ── Tarjeta compacta: título y días, el resto al tocar ──
  const renderPendiente = (task: Task) => {
    const v = describirVencimiento(task.deadline);
    const cuadro = cuadroDias(v);
    return (
      <TouchableOpacity
        key={task.id}
        style={[styles.card, v.nivel === 'vencida' && styles.cardVencida]}
        activeOpacity={0.8}
        onPress={() => setTareaAbierta(task)}
        accessibilityRole="button"
        accessibilityLabel={`${task.title}. ${v.texto}. Toca para ver el detalle`}
      >
        <View style={[styles.dayBox, { backgroundColor: FONDO_URGENCIA[v.nivel] }]}>
          <Text style={[styles.dayTop, { color: v.color }]}>{cuadro.arriba}</Text>
          <Text style={[styles.dayNum, { color: v.color }, cuadro.numero.length > 2 && { fontSize: 20 }]}>{cuadro.numero}</Text>
          {!!cuadro.abajo && <Text style={[styles.dayBottom, { color: v.color }]}>{cuadro.abajo}</Text>}
        </View>
        <View style={styles.cardInfo}>
          <Text style={styles.cardTitle} numberOfLines={2}>{task.title}</Text>
          <Text style={[styles.cardSub, { color: v.color }]} numberOfLines={1}>
            {v.texto} · {fechaCorta(task.deadline)}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color="#94a3b8" />
      </TouchableOpacity>
    );
  };

  const renderCompletada = (task: Task) => {
    const ev = evidenciaDe(task);
    return (
      <TouchableOpacity
        key={task.id}
        style={styles.card}
        activeOpacity={0.8}
        onPress={() => setTareaAbierta(task)}
        accessibilityRole="button"
        accessibilityLabel={`${task.title}, entregada. Toca para ver el detalle`}
      >
        <View style={[styles.dayBox, { backgroundColor: '#dcfce7' }]}>
          <Ionicons name="checkmark-circle" size={28} color="#16a34a" />
        </View>
        <View style={styles.cardInfo}>
          <Text style={styles.cardTitle} numberOfLines={2}>{task.title}</Text>
          <View style={styles.doneRow}>
            <Text style={styles.cardSubMuted} numberOfLines={1}>
              {ev ? `Entregado el ${fechaCorta(ev.date)}` : 'Entregado'}
            </Text>
            {ev && <Badge status={ev.status} />}
          </View>
        </View>
        <Ionicons name="chevron-forward" size={20} color="#94a3b8" />
      </TouchableOpacity>
    );
  };

  const lista = pestana === 'pendientes' ? pendingTasks : completedTasks;

  // ── Hoja de detalle ──
  const renderDetalle = () => {
    if (!tareaAbierta) return null;
    const task = tareaAbierta;

    if (task.completed) {
      const ev = evidenciaDe(task);
      const revisada = ev && (ev.status === 'Validado' || ev.status === 'Observado');
      return (
        <>
          <View style={[styles.sheetStatus, { backgroundColor: '#dcfce7' }]}>
            <Ionicons name="checkmark-circle" size={16} color="#15803d" />
            <Text style={[styles.sheetStatusText, { color: '#15803d' }]}>Actividad entregada</Text>
          </View>
          <Text style={styles.sheetTitle}>{task.title}</Text>
          {!!task.description && <Text style={styles.sheetDesc}>{task.description}</Text>}

          <View style={styles.infoBox}>
            <View style={styles.infoRow}>
              <Ionicons name="document-attach-outline" size={18} color="#64748b" />
              <Text style={styles.infoLabel}>Archivo</Text>
              <Text style={styles.infoValue} numberOfLines={1}>{ev?.fileName ?? 'Sin información'}</Text>
            </View>
            {ev && (
              <>
                <View style={styles.infoRow}>
                  <Ionicons name="send-outline" size={18} color="#64748b" />
                  <Text style={styles.infoLabel}>Enviado</Text>
                  <Text style={styles.infoValue}>{fechaLarga(ev.date)}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Ionicons name="shield-checkmark-outline" size={18} color="#64748b" />
                  <Text style={styles.infoLabel}>Estado</Text>
                  <View style={{ flex: 1, alignItems: 'flex-end' }}><Badge status={ev.status} /></View>
                </View>
              </>
            )}
          </View>

          {revisada && (
            <View style={[styles.reviewBox, ev!.status === 'Observado' ? styles.reviewObs : styles.reviewOk]}>
              <Text style={styles.reviewLabel}>
                {ev!.status === 'Observado' ? 'Observación' : 'Comentario'} de {ev!.reviewerName || 'la revisión'}
              </Text>
              <Text style={styles.reviewText}>
                {ev!.comment || (ev!.status === 'Validado' ? 'Documento aprobado.' : 'Corrige el documento y vuelve a subirlo.')}
              </Text>
            </View>
          )}

          {ev && (
            <TouchableOpacity
              style={[styles.bigBtn, { backgroundColor: ev.status === 'Observado' ? '#dc2626' : NAVY, marginTop: 16 }]}
              activeOpacity={0.85}
              onPress={() => abrirArchivo(ev)}
            >
              <Ionicons name={ev.status === 'Observado' ? 'cloud-upload' : 'document-text'} size={20} color="#fff" />
              <Text style={styles.bigBtnText}>{ev.status === 'Observado' ? 'Corregir entrega' : 'Ver archivo entregado'}</Text>
            </TouchableOpacity>
          )}
        </>
      );
    }

    const v = describirVencimiento(task.deadline);
    return (
      <>
        <View style={[styles.sheetStatus, { backgroundColor: FONDO_URGENCIA[v.nivel] }]}>
          <Ionicons name={v.nivel === 'vencida' ? 'alert-circle' : 'time'} size={16} color={v.color} />
          <Text style={[styles.sheetStatusText, { color: v.color }]}>{v.texto}</Text>
        </View>
        <Text style={styles.sheetTitle}>{task.title}</Text>

        <View style={styles.infoBox}>
          <View style={styles.infoRow}>
            <Ionicons name="calendar-outline" size={18} color="#64748b" />
            <Text style={styles.infoLabel}>Fecha límite</Text>
            <Text style={styles.infoValue}>{fechaLarga(task.deadline)}</Text>
          </View>
          <View style={styles.infoRow}>
            <Ionicons name="folder-outline" size={18} color="#64748b" />
            <Text style={styles.infoLabel}>Tipo</Text>
            <Text style={styles.infoValue}>{tipoLegible(task.documentType)}</Text>
          </View>
        </View>

        {!!task.description && (
          <>
            <Text style={styles.sheetSection}>Qué debes entregar</Text>
            <Text style={styles.sheetDesc}>{task.description}</Text>
          </>
        )}

        <Text style={styles.sheetSection}>¿Cómo quieres entregarlo?</Text>
        <View style={styles.actionsGrid}>
          <TouchableOpacity style={[styles.actionTile, { backgroundColor: '#eff6ff', borderColor: '#bfdbfe' }]} activeOpacity={0.85} onPress={() => handleSubirDirecto(task)}>
            <View style={[styles.actionIcon, { backgroundColor: '#2563eb' }]}>
              <Ionicons name="cloud-upload" size={22} color="#fff" />
            </View>
            <Text style={styles.actionTitle}>Subir archivo</Text>
            <Text style={styles.actionHint}>PDF, Word o imagen</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.actionTile, { backgroundColor: '#f5f3ff', borderColor: '#ddd6fe' }]} activeOpacity={0.85} onPress={() => handleEscanear(task)}>
            <View style={[styles.actionIcon, { backgroundColor: '#7c3aed' }]}>
              <Ionicons name="scan" size={22} color="#fff" />
            </View>
            <Text style={styles.actionTitle}>Escanear</Text>
            <Text style={styles.actionHint}>Con la cámara</Text>
          </TouchableOpacity>
        </View>
      </>
    );
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false} contentInsetAdjustmentBehavior="never">

        {/* Cabecera con el avance */}
        <View style={styles.hero}>
          {/* Azul extra por encima: en iOS, al rebotar la lista, se ve azul y no el fondo claro */}
          <View style={styles.heroBleed} pointerEvents="none" />
          <Text style={styles.heroLabel}>Tus entregas</Text>
          <View style={styles.heroCountRow}>
            <Text style={styles.heroCount}>{pendingTasks.length}</Text>
            <Text style={styles.heroCountLabel}>{pendingTasks.length === 1 ? 'pendiente' : 'pendientes'}</Text>
            {vencidas > 0 && (
              <View style={styles.heroAlert}>
                <Ionicons name="alert-circle" size={14} color="#fecaca" />
                <Text style={styles.heroAlertText}>{vencidas} {vencidas === 1 ? 'vencida' : 'vencidas'}</Text>
              </View>
            )}
          </View>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${avance * 100}%` }]} />
          </View>
          <Text style={styles.heroProgress}>{completedTasks.length} de {total} entregadas</Text>
        </View>

        {/* Pestañas */}
        <View style={styles.tabs}>
          {([
            ['pendientes', 'Pendientes', pendingTasks.length],
            ['completadas', 'Completadas', completedTasks.length],
          ] as [Pestana, string, number][]).map(([clave, texto, n]) => {
            const activa = pestana === clave;
            return (
              <TouchableOpacity
                key={clave}
                style={[styles.tab, activa && styles.tabActive]}
                onPress={() => setPestana(clave)}
                activeOpacity={0.8}
                accessibilityRole="tab"
                accessibilityState={{ selected: activa }}
              >
                <Text style={[styles.tabText, activa && styles.tabTextActive]}>{texto}</Text>
                <View style={[styles.tabCount, activa && styles.tabCountActive]}>
                  <Text style={[styles.tabCountText, activa && { color: '#fff' }]}>{n}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.list}>
          {pestana === 'pendientes' && pendingTasks.length > 0 && (
            <Text style={styles.hint}>Toca una actividad para ver el detalle y entregarla.</Text>
          )}

          {pestana === 'pendientes' ? lista.map(renderPendiente) : lista.map(renderCompletada)}

          {lista.length === 0 && (
            <View style={styles.empty}>
              <View style={styles.emptyIcon}>
                <Ionicons name={pestana === 'pendientes' ? 'happy-outline' : 'file-tray-outline'} size={40} color="#10b981" />
              </View>
              <Text style={styles.emptyTitle}>{pestana === 'pendientes' ? '¡Todo al día!' : 'Aún no hay entregas'}</Text>
              <Text style={styles.emptyText}>
                {pestana === 'pendientes'
                  ? 'No tienes actividades pendientes por ahora.'
                  : 'Las actividades que entregues aparecerán aquí.'}
              </Text>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Detalle al tocar una actividad */}
      <Modal visible={!!tareaAbierta} transparent animationType="slide" onRequestClose={() => setTareaAbierta(null)}>
        <View style={styles.sheetOverlay}>
          <TouchableOpacity style={styles.sheetBackdrop} activeOpacity={1} onPress={() => setTareaAbierta(null)} />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 8 }}>
              {renderDetalle()}
            </ScrollView>
            <TouchableOpacity style={styles.sheetClose} onPress={() => setTareaAbierta(null)}>
              <Text style={styles.sheetCloseText}>Cerrar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f1f4f9' },
  scroll: { paddingBottom: 32 },

  // Cabecera
  hero: {
    backgroundColor: NAVY,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 50,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  heroBleed: { position: 'absolute', left: 0, right: 0, top: -1000, height: 1000, backgroundColor: NAVY },
  heroLabel: { color: '#93c5fd', fontSize: 13, fontWeight: '700' },
  heroCountRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2, flexWrap: 'wrap' },
  heroCount: { color: '#ffffff', fontSize: 40, fontWeight: '800', lineHeight: 46 },
  heroCountLabel: { color: '#dbeafe', fontSize: 17, fontWeight: '600' },
  heroAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(220,38,38,0.35)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    marginLeft: 4,
  },
  heroAlertText: { color: '#fee2e2', fontSize: 12, fontWeight: '800' },
  progressTrack: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.15)', marginTop: 14, overflow: 'hidden' },
  progressFill: { height: 8, borderRadius: 4, backgroundColor: '#4ade80' },
  heroProgress: { color: '#cbd5e1', fontSize: 13, marginTop: 6 },

  // Pestañas
  tabs: {
    flexDirection: 'row',
    backgroundColor: '#ffffff',
    marginHorizontal: 16,
    marginTop: -28,
    padding: 6,
    borderRadius: 18,
    gap: 6,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 6,
  },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 46, borderRadius: 13 },
  tabActive: { backgroundColor: NAVY },
  tabText: { fontSize: 15, fontWeight: '700', color: '#475569' },
  tabTextActive: { color: '#ffffff' },
  tabCount: { minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 6, backgroundColor: '#f1f5f9', alignItems: 'center', justifyContent: 'center' },
  tabCountActive: { backgroundColor: 'rgba(255,255,255,0.22)' },
  tabCountText: { fontSize: 12, fontWeight: '800', color: '#475569' },

  // Lista compacta
  list: { paddingHorizontal: 16, paddingTop: 16 },
  hint: { fontSize: 13, color: '#64748b', marginBottom: 10, marginLeft: 2 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#ffffff',
    borderRadius: 18,
    padding: 12,
    marginBottom: 10,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  cardVencida: { borderWidth: 1.5, borderColor: '#fecaca' },
  dayBox: { width: 62, height: 66, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  dayTop: { fontSize: 10, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.4 },
  dayNum: { fontSize: 24, fontWeight: '900', lineHeight: 28 },
  dayBottom: { fontSize: 10, fontWeight: '700' },
  cardInfo: { flex: 1 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: '#0f172a', lineHeight: 20 },
  cardSub: { fontSize: 13, fontWeight: '700', marginTop: 4 },
  cardSubMuted: { fontSize: 13, color: '#64748b', flexShrink: 1 },
  doneRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4, flexWrap: 'wrap' },

  // Vacío
  empty: { alignItems: 'center', marginTop: 28, paddingHorizontal: 24 },
  emptyIcon: { width: 80, height: 80, borderRadius: 40, backgroundColor: '#ecfdf5', alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: '#0f172a', marginBottom: 6 },
  emptyText: { fontSize: 14, color: '#64748b', textAlign: 'center' },

  // Hoja de detalle
  sheetOverlay: { flex: 1, justifyContent: 'flex-end' },
  sheetBackdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(15,23,42,0.45)' },
  sheet: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 24,
    maxHeight: '88%',
  },
  sheetHandle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: '#cbd5e1', marginBottom: 16 },
  sheetStatus: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  sheetStatusText: { fontSize: 13, fontWeight: '800' },
  sheetTitle: { fontSize: 22, fontWeight: '800', color: '#0f172a', marginTop: 10, lineHeight: 28 },
  sheetSection: { fontSize: 13, fontWeight: '800', color: '#475569', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 18, marginBottom: 8 },
  sheetDesc: { fontSize: 15, color: '#334155', lineHeight: 22, marginTop: 4 },
  infoBox: { backgroundColor: '#f8fafc', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 4, marginTop: 14 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  infoLabel: { fontSize: 14, color: '#64748b', width: 92 },
  infoValue: { flex: 1, fontSize: 14, color: '#0f172a', fontWeight: '700', textAlign: 'right' },
  actionsGrid: { flexDirection: 'row', gap: 12 },
  actionTile: { flex: 1, borderRadius: 16, borderWidth: 1, padding: 14, gap: 6 },
  actionIcon: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  actionTitle: { fontSize: 16, fontWeight: '800', color: '#0f172a' },
  actionHint: { fontSize: 12, color: '#64748b' },
  reviewBox: { borderRadius: 14, padding: 14, marginTop: 14, borderLeftWidth: 4 },
  reviewOk: { backgroundColor: '#f0fdf4', borderLeftColor: '#22c55e' },
  reviewObs: { backgroundColor: '#fef2f2', borderLeftColor: '#ef4444' },
  reviewLabel: { fontSize: 12, fontWeight: '800', color: '#475569', marginBottom: 4 },
  reviewText: { fontSize: 14, color: '#334155', lineHeight: 20 },
  bigBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 52, borderRadius: 14 },
  bigBtnText: { color: '#ffffff', fontSize: 16, fontWeight: '800' },
  sheetClose: { alignSelf: 'center', marginTop: 8, paddingVertical: 10, paddingHorizontal: 24 },
  sheetCloseText: { color: '#64748b', fontSize: 15, fontWeight: '700' },
});
