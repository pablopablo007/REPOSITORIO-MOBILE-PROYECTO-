import React, { useMemo, useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, Modal, Alert, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Evidence, useData } from '../../contexts/DataContext';
import { periodoActual } from '../../utils/periodos';
import { ArchivoMuyGrandeError, mensajeDeError } from '../../utils/archivos';
import { useAuth } from '../../contexts/AuthContext';
import * as DocumentPicker from 'expo-document-picker';
import Toast from 'react-native-toast-message';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { SERVER_BASE_URL } from '../../services/api';
import AsyncStorage from '@react-native-async-storage/async-storage';

type StatusFilter = 'Todos' | 'Pendiente' | 'Validado' | 'Observado' | 'Escaneado';
const FILTERS: StatusFilter[] = ['Todos', 'Pendiente', 'Validado', 'Observado', 'Escaneado'];

// Orden y aspecto de los filtros en la fila deslizable.
const FILTER_CHIPS: { key: StatusFilter; label: string; icon: keyof typeof Ionicons.glyphMap; color: string }[] = [
  { key: 'Todos', label: 'Todos', icon: 'albums', color: '#1e2d4a' },
  { key: 'Pendiente', label: 'Pendientes', icon: 'time', color: '#d97706' },
  { key: 'Observado', label: 'Observados', icon: 'alert-circle', color: '#dc2626' },
  { key: 'Validado', label: 'Validados', icon: 'checkmark-circle', color: '#16a34a' },
  { key: 'Escaneado', label: 'Escaneados', icon: 'scan', color: '#7c3aed' },
];

const TODOS_LOS_PERIODOS = 'Todos los períodos';

const STATUS_STYLE: Record<string, { color: string; bg: string; icon: keyof typeof Ionicons.glyphMap; text: string }> = {
  Validado: { color: '#15803d', bg: '#dcfce7', icon: 'checkmark-circle', text: 'Validado' },
  Observado: { color: '#b91c1c', bg: '#fee2e2', icon: 'alert-circle', text: 'Observado' },
  Pendiente: { color: '#b45309', bg: '#fef3c7', icon: 'time', text: 'Pendiente' },
};

const estadoDe = (status: string) => STATUS_STYLE[status] ?? STATUS_STYLE.Pendiente;

const getFileIconData = (fileName: string) => {
  const ext = fileName.split('.').pop()?.toLowerCase();
  if (ext === 'pdf') return { bg: '#fee2e2', color: '#dc2626', text: 'PDF', icon: 'document-text' as const };
  if (ext === 'doc' || ext === 'docx') return { bg: '#dbeafe', color: '#2563eb', text: 'DOC', icon: 'document' as const };
  return { bg: '#dcfce7', color: '#16a34a', text: 'IMG', icon: 'image' as const };
};

const formatearFecha = (iso: string) =>
  new Date(iso).toLocaleDateString('es-EC', { day: '2-digit', month: 'short', year: 'numeric' });

const esEscaneado = (doc: Evidence) => !!(doc.scanned || doc.origen === 'escaneado');

const avisarErrorDeSubida = (err: unknown, titulo: string) => {
  if (err instanceof ArchivoMuyGrandeError) {
    Alert.alert('Archivo demasiado grande', err.message);
    return;
  }
  Toast.show({ type: 'error', text1: titulo, text2: mensajeDeError(err) });
};

export default function ArchivosScreen() {
  const { evidences, deleteEvidence, uploadEvidence, corregirEvidencia } = useData();
  const { user } = useAuth();
  const router = useRouter();
  // Llega desde las tarjetas del Inicio (p. ej. ?filtro=Pendiente); "t" fuerza el cambio aunque se repita.
  const { filtro, t } = useLocalSearchParams<{ filtro?: string; t?: string }>();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('Todos');
  const [periodoFiltro, setPeriodoFiltro] = useState(TODOS_LOS_PERIODOS);
  const [showPeriodSheet, setShowPeriodSheet] = useState(false);

  // Detalle de respaldo cuando el archivo no se puede abrir
  const [modalVisible, setModalVisible] = useState(false);
  const [archivoSeleccionado, setArchivoSeleccionado] = useState<Evidence | null>(null);

  const [descargandoId, setDescargandoId] = useState<string | null>(null);
  const [menuDocId, setMenuDocId] = useState<string | null>(null);

  useEffect(() => {
    if (filtro && (FILTERS as string[]).includes(filtro)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFilter(filtro as StatusFilter);
    }
  }, [filtro, t]);

  const previsualizarArchivo = async (doc: Evidence) => {
    const ext = doc.fileName.split('.').pop()?.toLowerCase();
    const isPdf = ext === 'pdf';

    // ── PDF: visor interno ──
    if (isPdf) {
      try {
        setDescargandoId(doc.id);
        const localUri = doc.uri || (doc as any).uriLocal;
        if (localUri && localUri.startsWith('file://')) {
          const info = await FileSystem.getInfoAsync(localUri);
          if (info.exists) {
            setDescargandoId(null);
            router.push({ pathname: '/visor-pdf', params: { uri: localUri, title: doc.fileName } });
            return;
          }
        }
        if (doc.fileUrl) {
          setDescargandoId(null);
          const fullUrl = doc.fileUrl.startsWith('http') ? doc.fileUrl : `${SERVER_BASE_URL}${doc.fileUrl}`;
          router.push({ pathname: '/visor-pdf', params: { remoteUrl: fullUrl, title: doc.fileName } });
          return;
        }
        setDescargandoId(null);
        setArchivoSeleccionado(doc);
        setModalVisible(true);
      } catch {
        setDescargandoId(null);
        Alert.alert('Error', 'No se pudo abrir el archivo.');
      }
      return;
    }

    // ── Otros formatos: compartir con una app del teléfono ──
    try {
      setDescargandoId(doc.id);
      const localUri = doc.uri || (doc as any).uriLocal;
      if (localUri && localUri.startsWith('file://')) {
        const info = await FileSystem.getInfoAsync(localUri);
        if (info.exists) {
          await Sharing.shareAsync(localUri, { mimeType: 'application/pdf', dialogTitle: doc.fileName });
          setDescargandoId(null);
          return;
        }
      }
      if (doc.fileUrl) {
        const token = await AsyncStorage.getItem('@auth_token');
        const destino = FileSystem.cacheDirectory + doc.fileName;
        const downloadOptions: FileSystem.DownloadOptions = {};
        if (token) downloadOptions.headers = { Authorization: `Bearer ${token}` };
        const { uri } = await FileSystem.downloadAsync(doc.fileUrl, destino, downloadOptions);
        const mimeType = (ext === 'doc' || ext === 'docx')
          ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          : 'application/octet-stream';
        await Sharing.shareAsync(uri, { mimeType, dialogTitle: doc.fileName });
        setDescargandoId(null);
        return;
      }
      setDescargandoId(null);
      setArchivoSeleccionado(doc);
      setModalVisible(true);
    } catch {
      setDescargandoId(null);
      Alert.alert('Error', 'No se pudo abrir el archivo. Verifica tu conexión a internet.');
    }
  };

  const myEvidences = useMemo(() => evidences.filter(e => e.docenteId === user?.id), [evidences, user?.id]);

  const conteos = useMemo(() => ({
    Todos: myEvidences.length,
    Pendiente: myEvidences.filter(e => e.status === 'Pendiente').length,
    Validado: myEvidences.filter(e => e.status === 'Validado').length,
    Observado: myEvidences.filter(e => e.status === 'Observado').length,
    Escaneado: myEvidences.filter(esEscaneado).length,
  }), [myEvidences]);

  // Períodos con documentos, del más reciente al más antiguo, con su cantidad.
  const periodos = useMemo(() => {
    const mapa = new Map<string, number>();
    myEvidences.forEach(e => { if (e.periodo) mapa.set(e.periodo, (mapa.get(e.periodo) ?? 0) + 1); });
    return [...mapa.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [myEvidences]);

  const visibleDocs = useMemo(() => {
    const termino = search.trim().toLowerCase();
    return myEvidences.filter(doc => {
      // Nombre de archivo, código CACES ("3.1.2") o nombre del indicador
      const matchSearch = !termino || [doc.fileName, doc.indicatorCode, doc.indicatorName]
        .some(campo => typeof campo === 'string' && campo.toLowerCase().includes(termino));
      const matchPeriodo = periodoFiltro === TODOS_LOS_PERIODOS || doc.periodo === periodoFiltro;
      const matchFilter =
        filter === 'Todos' ? true :
        filter === 'Escaneado' ? esEscaneado(doc) :
        doc.status === filter;
      return matchSearch && matchFilter && matchPeriodo;
    });
  }, [myEvidences, search, filter, periodoFiltro]);

  // Lo que necesita corrección va primero, en su propia sección.
  const observados = visibleDocs.filter(d => d.status === 'Observado');
  const resto = visibleDocs.filter(d => d.status !== 'Observado');
  const hayFiltros = filter !== 'Todos' || periodoFiltro !== TODOS_LOS_PERIODOS || search.trim() !== '';

  const limpiarFiltros = () => {
    setFilter('Todos');
    setPeriodoFiltro(TODOS_LOS_PERIODOS);
    setSearch('');
  };

  const handleSubirDirecto = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync();
      if (!result.canceled && result.assets.length > 0) {
        const file = result.assets[0];
        await uploadEvidence({
          docenteId: user?.id || '1',
          docenteName: user?.name || 'Prof. Pablo Mora',
          documentType: 'Otro',
          periodo: periodoActual(),
          fileName: file.name,
          fileUri: file.uri,
          fileSize: file.size,
        });
        Toast.show({ type: 'success', text1: 'Archivo subido correctamente' });
      }
    } catch (err) {
      avisarErrorDeSubida(err, 'No se pudo subir el archivo');
    }
  };

  // Reemplaza el archivo observado conservando tipo, período, indicador y actividad.
  const handleCorregir = async (doc: Evidence) => {
    try {
      const result = await DocumentPicker.getDocumentAsync();
      if (!result.canceled && result.assets.length > 0) {
        const file = result.assets[0];
        await corregirEvidencia(doc, { uri: file.uri, name: file.name, size: file.size });
        Toast.show({ type: 'success', text1: 'Versión corregida enviada', text2: 'Queda pendiente de revisión.' });
      }
    } catch (err) {
      avisarErrorDeSubida(err, 'No se pudo enviar la corrección');
    }
  };

  const confirmDelete = (docId: string) => {
    Alert.alert('Eliminar archivo', '¿Estás seguro de que deseas eliminar este documento?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: () => {
          deleteEvidence(docId);
          Toast.show({ type: 'success', text1: 'Archivo eliminado' });
        },
      },
    ]);
  };

  // ── Tarjeta de documento ─────────────────────────────────
  const renderDoc = (doc: Evidence) => {
    const iconData = getFileIconData(doc.fileName);
    const estado = estadoDe(doc.status);
    const isObservado = doc.status === 'Observado';
    const isDownloading = descargandoId === doc.id;
    const isMenuOpen = menuDocId === doc.id;

    return (
      <View key={doc.id} style={[styles.card, isObservado && styles.cardObservado]}>
        <View style={styles.cardMain}>
        <TouchableOpacity
          style={styles.cardTouch}
          activeOpacity={0.75}
          onPress={() => { setMenuDocId(null); previsualizarArchivo(doc); }}
          onLongPress={() => setMenuDocId(isMenuOpen ? null : doc.id)}
          disabled={isDownloading}
          accessibilityRole="button"
          accessibilityLabel={`Abrir ${doc.fileName}, ${estado.text}`}
        >
          <View style={[styles.typeTile, { backgroundColor: iconData.bg }]}>
            <Ionicons name={iconData.icon} size={20} color={iconData.color} />
            <Text style={[styles.typeTileText, { color: iconData.color }]}>{iconData.text}</Text>
          </View>

          <View style={styles.cardInfo}>
            <Text style={styles.cardName} numberOfLines={2}>{doc.fileName}</Text>

            <View style={styles.tagsRow}>
              <View style={[styles.statusTag, { backgroundColor: estado.bg }]}>
                <Ionicons name={estado.icon} size={12} color={estado.color} />
                <Text style={[styles.statusTagText, { color: estado.color }]}>{estado.text}</Text>
              </View>
              {!!doc.indicatorCode && (
                <View style={styles.tag}>
                  <Ionicons name="bookmark" size={11} color="#1d4ed8" />
                  <Text style={[styles.tagText, { color: '#1d4ed8' }]}>CACES {doc.indicatorCode}</Text>
                </View>
              )}
              {!!doc.periodo && (
                <View style={styles.tag}>
                  <Ionicons name="calendar-outline" size={11} color="#475569" />
                  <Text style={styles.tagText}>{doc.periodo}</Text>
                </View>
              )}
              {esEscaneado(doc) && (
                <View style={styles.tag}>
                  <Ionicons name="scan" size={11} color="#7c3aed" />
                  <Text style={[styles.tagText, { color: '#7c3aed' }]}>Escaneado</Text>
                </View>
              )}
            </View>

            <Text style={styles.cardDate}>{doc.documentType} · Subido el {formatearFecha(doc.date)}</Text>
          </View>
        </TouchableOpacity>

          {isDownloading ? (
            <ActivityIndicator size="small" color="#2563eb" style={styles.moreBtn} />
          ) : (
            <TouchableOpacity
              style={styles.moreBtn}
              onPress={() => setMenuDocId(isMenuOpen ? null : doc.id)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Más opciones para ${doc.fileName}`}
            >
              <Ionicons name={isMenuOpen ? 'close' : 'ellipsis-vertical'} size={18} color="#64748b" />
            </TouchableOpacity>
          )}
        </View>

        {/* Observado: motivo completo y acción principal grande */}
        {isObservado && (
          <View style={styles.fixArea}>
            <View style={styles.fixReason}>
              <Ionicons name="chatbubble-ellipses" size={16} color="#b91c1c" style={{ marginTop: 1 }} />
              <Text style={styles.fixReasonText} numberOfLines={3}>
                {doc.comment || 'El revisor marcó este documento como observado.'}
              </Text>
            </View>
            <View style={styles.fixActions}>
              <TouchableOpacity
                style={styles.fixBtn}
                activeOpacity={0.85}
                onPress={() => { setMenuDocId(null); handleCorregir(doc); }}
                accessibilityRole="button"
                accessibilityLabel={`Corregir ${doc.fileName}`}
              >
                <Ionicons name="cloud-upload" size={17} color="#fff" />
                <Text style={styles.fixBtnText}>Corregir ahora</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.detailBtn}
                activeOpacity={0.7}
                onPress={() => router.push({ pathname: '/(docente)/detalle-archivo', params: { id: doc.id } })}
              >
                <Text style={styles.detailBtnText}>Ver detalle</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Acciones secundarias, visibles con el botón ⋯ */}
        {isMenuOpen && (
          <View style={styles.menuRow}>
            <TouchableOpacity style={styles.menuBtn} onPress={() => { setMenuDocId(null); previsualizarArchivo(doc); }}>
              <Ionicons name="eye-outline" size={17} color="#2563eb" />
              <Text style={[styles.menuBtnText, { color: '#2563eb' }]}>Ver</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.menuBtn}
              onPress={() => { setMenuDocId(null); router.push({ pathname: '/(docente)/detalle-archivo', params: { id: doc.id } }); }}
            >
              <Ionicons name="information-circle-outline" size={17} color="#475569" />
              <Text style={styles.menuBtnText}>Detalle</Text>
            </TouchableOpacity>
            {!isObservado && (
              <TouchableOpacity style={styles.menuBtn} onPress={() => { setMenuDocId(null); confirmDelete(doc.id); }}>
                <Ionicons name="trash-outline" size={17} color="#dc2626" />
                <Text style={[styles.menuBtnText, { color: '#dc2626' }]}>Eliminar</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>
    );
  };

  const resumen =
    conteos.Observado > 0
      ? `${conteos.Observado} ${conteos.Observado === 1 ? 'requiere' : 'requieren'} corrección · ${conteos.Validado} validados`
      : `${conteos.Pendiente} pendientes · ${conteos.Validado} validados`;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="never">

        {/* Cabecera: total y acciones principales siempre a la vista */}
        <View style={styles.hero}>
          {/* Azul extra por encima: en iOS, al rebotar la lista, se ve azul y no el fondo claro */}
          <View style={styles.heroBleed} pointerEvents="none" />
          <View style={styles.heroTop}>
            <View>
              <Text style={styles.heroLabel}>Tu repositorio</Text>
              <View style={styles.heroCountRow}>
                <Text style={styles.heroCount}>{conteos.Todos}</Text>
                <Text style={styles.heroCountLabel}>{conteos.Todos === 1 ? 'documento' : 'documentos'}</Text>
              </View>
              <Text style={styles.heroSummary}>{resumen}</Text>
            </View>
            <View style={styles.heroIcon}>
              <Ionicons name="folder-open" size={28} color="#93c5fd" />
            </View>
          </View>

          <View style={styles.heroActions}>
            <TouchableOpacity style={[styles.heroBtn, styles.heroBtnPrimary]} activeOpacity={0.85} onPress={handleSubirDirecto}>
              <Ionicons name="cloud-upload" size={20} color="#1e2d4a" />
              <Text style={styles.heroBtnPrimaryText}>Subir archivo</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.heroBtn, styles.heroBtnSecondary]} activeOpacity={0.85} onPress={() => router.push('/escaner')}>
              <Ionicons name="scan" size={20} color="#ffffff" />
              <Text style={styles.heroBtnSecondaryText}>Escanear</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Búsqueda + período en una sola tarjeta */}
        <View style={styles.searchCard}>
          <View style={styles.searchBox}>
            <Ionicons name="search" size={18} color="#64748b" />
            <TextInput
              style={styles.searchInput}
              placeholder="Nombre o código CACES"
              placeholderTextColor="#94a3b8"
              value={search}
              onChangeText={setSearch}
              autoCorrect={false}
            />
            {!!search && (
              <TouchableOpacity onPress={() => setSearch('')} hitSlop={8} accessibilityLabel="Borrar búsqueda">
                <Ionicons name="close-circle" size={18} color="#94a3b8" />
              </TouchableOpacity>
            )}
          </View>
          <TouchableOpacity
            style={[styles.periodBtn, periodoFiltro !== TODOS_LOS_PERIODOS && styles.periodBtnActive]}
            onPress={() => setShowPeriodSheet(true)}
            accessibilityRole="button"
            accessibilityLabel={`Período: ${periodoFiltro}`}
          >
            <Ionicons name="calendar" size={16} color={periodoFiltro !== TODOS_LOS_PERIODOS ? '#fff' : '#1e2d4a'} />
            <Text
              style={[styles.periodBtnText, periodoFiltro !== TODOS_LOS_PERIODOS && { color: '#fff' }]}
              numberOfLines={1}
            >
              {periodoFiltro === TODOS_LOS_PERIODOS ? 'Período' : periodoFiltro}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Filtros por estado: una sola fila, con cantidades */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          {FILTER_CHIPS.map(chip => {
            const activo = filter === chip.key;
            return (
              <TouchableOpacity
                key={chip.key}
                style={[styles.chip, activo && { backgroundColor: chip.color, borderColor: chip.color }]}
                onPress={() => setFilter(chip.key)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityState={{ selected: activo }}
              >
                <Ionicons name={chip.icon} size={15} color={activo ? '#fff' : chip.color} />
                <Text style={[styles.chipText, activo && { color: '#fff' }]}>{chip.label}</Text>
                <View style={[styles.chipCount, activo && { backgroundColor: 'rgba(255,255,255,0.25)' }]}>
                  <Text style={[styles.chipCountText, activo && { color: '#fff' }]}>{conteos[chip.key]}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {hayFiltros && (
          <View style={styles.filterInfo}>
            <Text style={styles.filterInfoText}>Mostrando {visibleDocs.length} de {myEvidences.length}</Text>
            <TouchableOpacity onPress={limpiarFiltros} hitSlop={8}>
              <Text style={styles.filterInfoLink}>Limpiar filtros</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.list}>
          {observados.length > 0 && (
            <>
              <View style={styles.sectionHeader}>
                <View style={[styles.sectionDot, { backgroundColor: '#dc2626' }]} />
                <Text style={[styles.sectionTitle, { color: '#b91c1c' }]}>Requiere corrección ({observados.length})</Text>
              </View>
              {observados.map(renderDoc)}
            </>
          )}

          {resto.length > 0 && (
            <>
              <View style={[styles.sectionHeader, observados.length > 0 && { marginTop: 12 }]}>
                <View style={styles.sectionDot} />
                <Text style={styles.sectionTitle}>
                  {observados.length > 0 ? 'Otros documentos' : 'Documentos'} ({resto.length})
                </Text>
              </View>
              {resto.map(renderDoc)}
            </>
          )}

          {visibleDocs.length === 0 && (
            <View style={styles.emptyState}>
              <View style={styles.emptyIconBox}>
                <Ionicons name={hayFiltros ? 'search' : 'folder-open-outline'} size={40} color="#94a3b8" />
              </View>
              <Text style={styles.emptyTitle}>{hayFiltros ? 'Sin resultados' : 'Aún no tienes documentos'}</Text>
              <Text style={styles.emptySubtitle}>
                {hayFiltros
                  ? 'Ningún documento coincide con la búsqueda o los filtros.'
                  : 'Sube un archivo o escanea un documento para empezar.'}
              </Text>
              {hayFiltros ? (
                <TouchableOpacity style={styles.emptyBtn} onPress={limpiarFiltros} activeOpacity={0.85}>
                  <Ionicons name="refresh" size={18} color="#fff" />
                  <Text style={styles.emptyBtnText}>Limpiar filtros</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity style={styles.emptyBtn} onPress={handleSubirDirecto} activeOpacity={0.85}>
                  <Ionicons name="cloud-upload" size={18} color="#fff" />
                  <Text style={styles.emptyBtnText}>Subir documento</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>
      </ScrollView>

      {/* Hoja de períodos */}
      <Modal visible={showPeriodSheet} transparent animationType="slide" onRequestClose={() => setShowPeriodSheet(false)}>
        <View style={styles.sheetOverlay}>
          <TouchableOpacity style={styles.sheetBackdrop} activeOpacity={1} onPress={() => setShowPeriodSheet(false)} />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Filtrar por período</Text>
            {[[TODOS_LOS_PERIODOS, myEvidences.length] as [string, number], ...periodos].map(([p, n]) => {
              const activo = periodoFiltro === p;
              return (
                <TouchableOpacity
                  key={p}
                  style={[styles.sheetItem, activo && styles.sheetItemActive]}
                  onPress={() => { setPeriodoFiltro(p); setShowPeriodSheet(false); }}
                >
                  <Ionicons name={activo ? 'radio-button-on' : 'radio-button-off'} size={20} color={activo ? '#2563eb' : '#94a3b8'} />
                  <Text style={[styles.sheetItemText, activo && { color: '#1e2d4a', fontWeight: '800' }]}>{p}</Text>
                  <Text style={styles.sheetItemCount}>{n}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </Modal>

      {/* Detalle de respaldo (cuando el archivo no se puede abrir) */}
      <Modal visible={modalVisible} transparent animationType="slide" onRequestClose={() => setModalVisible(false)}>
        <View style={styles.sheetOverlay}>
          <TouchableOpacity style={styles.sheetBackdrop} activeOpacity={1} onPress={() => setModalVisible(false)} />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            {archivoSeleccionado && (
              <>
                <View style={[styles.previewIcon, { backgroundColor: getFileIconData(archivoSeleccionado.fileName).bg }]}>
                  <Ionicons
                    name={getFileIconData(archivoSeleccionado.fileName).icon}
                    size={44}
                    color={getFileIconData(archivoSeleccionado.fileName).color}
                  />
                </View>
                <Text style={styles.previewName}>{archivoSeleccionado.fileName}</Text>
                <Text style={styles.previewMeta}>
                  {archivoSeleccionado.documentType} · {formatearFecha(archivoSeleccionado.date)}
                </Text>
                <Text style={styles.previewNote}>No se pudo abrir el archivo en este dispositivo.</Text>
                {archivoSeleccionado.status === 'Observado' && (
                  <TouchableOpacity
                    style={[styles.fixBtn, { alignSelf: 'stretch', marginTop: 16 }]}
                    onPress={() => { setModalVisible(false); handleCorregir(archivoSeleccionado); }}
                  >
                    <Ionicons name="cloud-upload" size={17} color="#fff" />
                    <Text style={styles.fixBtnText}>Subir versión corregida</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={styles.sheetClose} onPress={() => setModalVisible(false)}>
                  <Text style={styles.sheetCloseText}>Cerrar</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const NAVY = '#1e2d4a';

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f1f4f9' },
  scroll: { paddingBottom: 32 },

  // Cabecera
  hero: {
    backgroundColor: NAVY,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 52,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  heroBleed: { position: 'absolute', left: 0, right: 0, top: -1000, height: 1000, backgroundColor: NAVY },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  heroLabel: { color: '#93c5fd', fontSize: 13, fontWeight: '700' },
  heroCountRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 2 },
  heroCount: { color: '#ffffff', fontSize: 40, fontWeight: '800', lineHeight: 46 },
  heroCountLabel: { color: '#dbeafe', fontSize: 17, fontWeight: '600' },
  heroSummary: { color: '#cbd5e1', fontSize: 13, marginTop: 2 },
  heroIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: 'rgba(147,197,253,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroActions: { flexDirection: 'row', gap: 12, marginTop: 18 },
  heroBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 50,
    borderRadius: 14,
  },
  heroBtnPrimary: { backgroundColor: '#ffffff' },
  heroBtnPrimaryText: { color: NAVY, fontSize: 15, fontWeight: '800' },
  heroBtnSecondary: { backgroundColor: '#2563eb' },
  heroBtnSecondaryText: { color: '#ffffff', fontSize: 15, fontWeight: '800' },

  // Búsqueda
  searchCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#ffffff',
    marginHorizontal: 16,
    marginTop: -30,
    padding: 8,
    borderRadius: 18,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 6,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#f1f5f9',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 46,
  },
  searchInput: { flex: 1, fontSize: 15, color: '#0f172a', fontWeight: '500' },
  periodBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 46,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#e8eef8',
    maxWidth: 150,
  },
  periodBtnActive: { backgroundColor: NAVY },
  periodBtnText: { fontSize: 13, fontWeight: '800', color: NAVY, flexShrink: 1 },

  // Filtros
  chipsRow: { gap: 8, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 12,
    paddingRight: 6,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  chipText: { fontSize: 14, fontWeight: '700', color: '#334155' },
  chipCount: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    paddingHorizontal: 6,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipCountText: { fontSize: 12, fontWeight: '800', color: '#475569' },
  filterInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  filterInfoText: { fontSize: 13, color: '#64748b', fontWeight: '600' },
  filterInfoLink: { fontSize: 13, color: '#2563eb', fontWeight: '800' },

  // Lista
  list: { paddingHorizontal: 16, paddingTop: 14 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10, marginLeft: 2 },
  sectionDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#94a3b8' },
  sectionTitle: { fontSize: 13, fontWeight: '800', color: '#475569', textTransform: 'uppercase', letterSpacing: 0.6 },

  card: {
    backgroundColor: '#ffffff',
    borderRadius: 18,
    marginBottom: 12,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
    overflow: 'hidden',
  },
  cardObservado: { borderWidth: 1.5, borderColor: '#fca5a5' },
  cardMain: { flexDirection: 'row', alignItems: 'flex-start', padding: 14, gap: 10 },
  cardTouch: { flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  typeTile: { width: 50, height: 56, borderRadius: 14, alignItems: 'center', justifyContent: 'center', gap: 2 },
  typeTileText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  cardInfo: { flex: 1 },
  cardName: { fontSize: 15, fontWeight: '800', color: '#0f172a', lineHeight: 20 },
  tagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  statusTag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  statusTagText: { fontSize: 12, fontWeight: '800' },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: '#f1f5f9' },
  tagText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  cardDate: { fontSize: 12, color: '#94a3b8', marginTop: 8 },
  moreBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f8fafc' },

  fixArea: { backgroundColor: '#fff5f5', paddingHorizontal: 14, paddingTop: 12, paddingBottom: 14, borderTopWidth: 1, borderTopColor: '#fee2e2' },
  fixReason: { flexDirection: 'row', gap: 8 },
  fixReasonText: { flex: 1, fontSize: 14, color: '#7f1d1d', lineHeight: 20 },
  fixActions: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 },
  fixBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#dc2626',
  },
  fixBtnText: { color: '#ffffff', fontSize: 15, fontWeight: '800' },
  detailBtn: { height: 46, paddingHorizontal: 14, justifyContent: 'center' },
  detailBtnText: { color: '#b91c1c', fontSize: 14, fontWeight: '800' },

  menuRow: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#f1f5f9' },
  menuBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12 },
  menuBtnText: { fontSize: 13, fontWeight: '700', color: '#475569' },

  // Vacío
  emptyState: { alignItems: 'center', marginTop: 32, paddingHorizontal: 24 },
  emptyIconBox: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: '#e2e8f0',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: '#0f172a', marginBottom: 6 },
  emptySubtitle: { fontSize: 14, color: '#64748b', textAlign: 'center', marginBottom: 20, lineHeight: 20 },
  emptyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#2563eb',
    paddingHorizontal: 22,
    height: 48,
    borderRadius: 14,
  },
  emptyBtnText: { fontSize: 15, fontWeight: '800', color: '#ffffff' },

  // Hojas inferiores
  sheetOverlay: { flex: 1, justifyContent: 'flex-end' },
  sheetBackdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(15,23,42,0.45)' },
  sheet: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 32,
    alignItems: 'stretch',
  },
  sheetHandle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: '#cbd5e1', marginBottom: 14 },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: '#0f172a', marginBottom: 10 },
  sheetItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 12, borderRadius: 12 },
  sheetItemActive: { backgroundColor: '#eff6ff' },
  sheetItemText: { flex: 1, fontSize: 16, color: '#334155', fontWeight: '600' },
  sheetItemCount: { fontSize: 14, color: '#64748b', fontWeight: '700' },
  sheetClose: { alignSelf: 'center', marginTop: 12, padding: 12 },
  sheetCloseText: { color: '#64748b', fontSize: 15, fontWeight: '700' },

  previewIcon: { alignSelf: 'center', width: 88, height: 88, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  previewName: { fontSize: 18, fontWeight: '800', color: '#0f172a', textAlign: 'center' },
  previewMeta: { fontSize: 14, color: '#64748b', textAlign: 'center', marginTop: 4 },
  previewNote: { fontSize: 13, color: '#94a3b8', textAlign: 'center', marginTop: 10 },
});
