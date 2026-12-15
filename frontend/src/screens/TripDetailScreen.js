import { FontAwesome6 } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { LinearGradient } from "expo-linear-gradient";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import {
  ActivityIndicator,
  Image,
  ImageBackground,
  Keyboard,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import Modal from "../components/ui/AppModal";

import ScreenContainer from "../components/layout/ScreenContainer";
import MapCanvas from "../components/map/MapCanvas";
import ParticipantSearch from "../components/trip/ParticipantSearch";
import GroupMemberList from "../components/trip/GroupMemberList";
import TripInvitationLink from "../components/trip/TripInvitationLink";
import ExpenseSummaryCard from "../components/trip/ExpenseSummaryCard";
import ExpenseList from "../components/trip/ExpenseList";
import ExpenseDetailModal from "../components/trip/ExpenseDetailModal";
import MyBalanceBreakdownModal from "../components/trip/MyBalanceBreakdownModal";
import SettlementBalances from "../components/trip/SettlementBalances";
import SettlementTransfers from "../components/trip/SettlementTransfers";
import SentInvitationsList from "../components/trip/SentInvitationsList";
import ResultadosVotacion from "../components/trip/ResultadosVotacion";
import DocumentosPorCategoria, { ID_TODAS } from "../components/trip/DocumentsByCategory";
import InformacionRelevantePorTipo, { ID_TODAS as ID_TODAS_INFO } from "../components/trip/InformationByCategory";
import ChecklistsByCategory, { ID_TODAS as ID_TODAS_CHECKLIST } from "../components/trip/ChecklistsByCategory";
import AvatarStack from "../components/ui/AvatarStack";
import IconCircleButton from "../components/ui/IconCircleButton";
import PrimaryButton from "../components/ui/PrimaryButton";
import SegmentedControl from "../components/ui/SegmentedControl";
import StatusPill from "../components/ui/StatusPill";
import {
  addTripParticipant,
  onTripFinishedError,
  emitirVoto,
  modificarVoto,
  cancelarVotacion,
  resolverEmpateVotacion,
  getCurrentUser,
  getTripSettlement,
  getTripDetail,
  getItinerarySocketUrl,
  getVotaciones,
  getResultadosVotacion,
  getProgresoVotacion,
  getUsers,
  getSentInvitations,
  cancelSentInvitation,
  markSettlementTransferPaid,
  getMySettlementBalance,
  rejectSettlementTransfer,
  reportSettlementTransfer,
  removeTripExternalInvitation,
  removeTripParticipant,
  rebuildTripSettlement,
  deleteTrip,
  updateActivity,
  moveActivity,
  getTripParticipants,
  getExpenseCategories,
  getTripExpenses,
  getExpenseDetail,
  deleteExpense,
  getTripDocuments,
  getDocumentCategories,
  downloadTripDocument,
  deleteTripDocument,
  getRepositorioItems,
  deleteRepositorioItem,
  createActivity,
  createTransfer,
  hideTransfer,
  updateTransfer,
  deleteActivity,
  generateTripRoute,
  leaveTrip,
  transferTripAdministration,
  getChecklists,
  getChecklistCategories,
  deleteChecklist,
  toggleChecklistCompletada,
  getActivitySuggestions,
} from "../services/api";
import { colorDeDestino, colorSuaveDeDestino, colors, radii, spacing, surfaces, textStyles } from "../theme/tokens";

import {
  guardarParticipantesEnCache,
  guardarCategoriasEnCache,
} from "../database/gastosLocal";
import {
  esErrorDeRed,
  guardarDocumentoOffline,
  guardarItinerarioOffline,
  listarDocumentosOffline,
  obtenerItinerarioOffline,
  offlineDisponible,
  quitarDocumentoOffline,
} from "../database/offlineViajes";

import AddActivityScreen from "./AddActivityScreen";
import AddTrasladoScreen from "./AddTrasladoScreen";
import AccesosDestino from "../components/trip/AccesosDestino";
import DayRouteSection from "../components/trip/DayRouteSection";
import EncabezadoDestino, { MarcaLlegada } from "../components/trip/EncabezadoDestino";
import ChipDia from "../components/trip/ChipDia";
import useFotosDestinos from "../hooks/useFotosDestinos";
import { TIPOS_DIA, agregarDestinosADias, chipDelDia } from "../utils/destinosDias";
import TrasladoCard from "../components/trip/TrasladoCard";
import { refDeTramo, tramosDelDia, tramosSinAgendar } from "../utils/traslados";
import AddGastoScreen from "./AddGastoScreen";
import CrearVotacionScreen from "./CreateVotationScreen";
import DocumentsScreen from "./DocumentsScreen";
import EditDocumentScreen from "./EditDocumentScreen";
import GuardarInformacionScreen from "./InformationScreen";
import CrearChecklistScreen from "./CreateChecklistScreen";
import { agregarChecklistSinDuplicar } from "../utils/checklistLista";
import useItinerarioViewPreference from "../hooks/useItinerarioViewPreference";
import useResponsive from "../hooks/useResponsive";
import useConexion from "../hooks/useConexion";
import ItinerarioViewToggle from "../components/trip/ItinerarioViewToggle";
import ItinerarioCalendarView from "../components/trip/ItinerarioCalendarView";
import ExportarItinerarioModal from "../components/trip/ExportarItinerarioModal";
import { buildRouteMarkers } from "../utils/routeMarkers";
import DayAgenda from "../components/trip/DayAgenda";
import { isTodayISO, resumenDelDia } from "../utils/agenda";
import { getTripLock } from "../utils/tripLock";
import { formatMoney, formatMoneyCompacto } from "../utils/money";
import TextoAjustable from "../components/ui/TextoAjustable";
import { centerInScroll } from "../utils/scrollHelpers";
import { tecladoUnificado } from "../utils/tecladoExperimental";
import { confirmacionDeMovimiento } from "../utils/moverActividad";
import ActivitySuggestionsScreen from "./ActivitySuggestionsScreen";
import CompleteFreeDaysScreen from "./CompleteFreeDaysScreen";
import DaySuggestionsSection from "../components/trip/DaySuggestionsSection";
import TripAssistantButton from "../components/assistant/TripAssistantButton";

import { appAlert } from "../components/ui/AppDialog";
import { datosSubidaDesdeTarea, ofrecerSubirDocumentoTarea } from "../utils/documentosTareas";
import { avisoTareasAlEliminar } from "../utils/dialogosActividad";
import { abrirPdfOffline } from "../utils/abrirPdfOffline";
import { esErrorDeLimite, mostrarLimiteAlcanzado } from "../utils/limitesPlan";

const tabs = [
  { id: "resumen", label: "Resumen", icon: "chart-pie" },
  { id: "itinerario", label: "Itinerario", icon: "map" },
  { id: "gastos", label: "Gastos", icon: "sack-dollar" },
  { id: "docs", label: "Docs", icon: "folder" },
  { id: "checklist", label: "Checklist", icon: "list-check" },
  { id: "votar", label: "Votar", icon: "check-to-slot" },
  { id: "grupo", label: "Grupo", icon: "users" },
];

const MENSAJE_SIN_DATOS_OFFLINE =
  "Este viaje todavía no está disponible sin conexión. Abrilo con conexión al menos una vez.";
const MENSAJE_SIN_CONEXION = "No hay conexión. Revisá tu internet e intentá de nuevo.";


function tabValida(tab) {
  return tabs.some((t) => t.id === tab) ? tab : "resumen";
}


function fechaISO(valor) {
  if (!valor) return "";
  if (valor instanceof Date) {
    return Number.isNaN(valor.getTime()) ? "" : valor.toISOString().slice(0, 10);
  }
  return String(valor).slice(0, 10);
}

function normalizeTrip(raw) {
  if (!raw) return null;
  const destinationNames =
    Array.isArray(raw.destinations) && raw.destinations.length > 0
      ? raw.destinations.map((d) => d.name ?? d.Nombre).filter(Boolean).join(", ")
      : raw.destination ?? raw.Destino ?? "Destino";

  return {
    id: raw.id ?? raw.IdViaje ?? null,
    title: raw.title ?? raw.Titulo ?? "Viaje sin nombre",
    destination: destinationNames,
    description: raw.description ?? raw.Descripcion ?? "",
    status: (raw.status ?? raw.Estado ?? "activo").toLowerCase(),
    hasLeft: raw.hasLeft ?? raw.HasLeft ?? false,
    infoEditableUntil: raw.infoEditableUntil ?? null,
    currency: raw.currency ?? raw.Moneda ?? "EUR",
    startDate: fechaISO(raw.startDate ?? raw.FechaInicio),
    endDate: fechaISO(raw.endDate ?? raw.FechaFin),
    participantUserIds: raw.participantUserIds ?? [],
    invitedEmails: raw.invitedEmails ?? [],
    participants: raw.participants ?? [],
    externalInvitations: raw.externalInvitations ?? [],
    admin: raw.admin ?? null,
    cronograma: raw.cronograma ?? raw.Cronograma ?? raw.dias ?? [],
    traslados: raw.traslados ?? [],
    destinations: raw.destinations ?? [],
    image:
      raw.image ??
      "https://images.unsplash.com/photo-1570077188670-e3a8d69ac5ff?auto=format&fit=crop&w=1400&q=80",
  };
}


function tripInicialDesdeParams(params) {
  const trip = params?.trip;
  if (trip && typeof trip === "object") return normalizeTrip(trip);
  const id = Number(params?.tripId);
  if (Number.isInteger(id) && id > 0) {
    return normalizeTrip({ id, title: "", destination: "" });
  }
  return null;
}

function formatHeroDate(trip) {
  if (!trip.startDate || !trip.endDate) return "Fechas por definir";
  const start = new Date(trip.startDate);
  const end = new Date(trip.endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return "Fechas por definir";
  const formatter = new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  return `${formatter.format(start)} · ${formatter.format(end)}`;
}

function normalizeRuta(raw) {
  if (!raw) return null;
  return {
    id: raw.idRutaDiaria ?? raw.IdRutaDiaria,
    modo: raw.modo ?? raw.Modo ?? "walking",
    distanciaMetros: raw.distanciaMetros ?? raw.DistanciaMetros ?? 0,
    duracionSegundos: raw.duracionSegundos ?? raw.DuracionSegundos ?? 0,
    idsActividadesOrdenadas: raw.idsActividadesOrdenadas ?? raw.IdsActividadesOrdenadas ?? [],
    polilineaCodificada: raw.polilineaCodificada ?? raw.PolilineaCodificada ?? null,
    idDestino: raw.idDestino ?? raw.IdDestino ?? null,
    nombreDestino: raw.nombreDestino ?? raw.NombreDestino ?? null,
  };
}

function formatDayDate(dateString) {
  if (!dateString) return "";
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return "";

  const formattedDate = new Intl.DateTimeFormat("es-AR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    timeZone: "UTC",
  }).format(date);

  return formattedDate.replace(/(\p{L})\p{L}*/gu, (word) =>
    word.charAt(0).toLocaleUpperCase("es-AR") + word.slice(1).toLocaleLowerCase("es-AR")
  );
}

function formatDayDateCorta(dateString) {
  if (!dateString) return "";
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return "";

  const formattedDate = new Intl.DateTimeFormat("es-AR", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  }).format(date);

  return formattedDate.replace(/(\p{L})\p{L}*/gu, (word) =>
    word.charAt(0).toLocaleUpperCase("es-AR") + word.slice(1).toLocaleLowerCase("es-AR")
  );
}

function formatFechaHoraCierre(dateString) {
  if (!dateString) return "";
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return "";

  return new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function formatearSincronizacion(isoString) {
  if (!isoString) return "";
  const fecha = new Date(isoString);
  if (Number.isNaN(fecha.getTime())) return "";

  return new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(fecha);
}

function esImagen(nombreArchivo) {
  return /\.(jpe?g|png)$/i.test(String(nombreArchivo ?? ""));
}

function hoyLocalISO() {
  const ahora = new Date();
  const mes = String(ahora.getMonth() + 1).padStart(2, "0");
  const dia = String(ahora.getDate()).padStart(2, "0");
  return `${ahora.getFullYear()}-${mes}-${dia}`;
}

const ESTADO_VOTACION_LABEL = {
  abierta: "Activa",
  cerrada: "Cerrada",
  cancelada: "Cancelada",
};

function avisar(titulo, mensaje) {
  appAlert(titulo, mensaje);
}

function mostrarAlertaConfirmacion(titulo, mensaje, onAceptar) {
  appAlert(
    titulo,
    mensaje,
    onAceptar ? [{ text: "Aceptar", onPress: onAceptar }] : undefined
  );
}

function confirmar(titulo, mensaje, onConfirmar) {
  appAlert(titulo, mensaje, [
    { text: "Volver", style: "cancel" },
    { text: "Confirmar", style: "destructive", onPress: onConfirmar },
  ]);
}

function computeCenterFromMarkers(markers) {
  if (!Array.isArray(markers) || markers.length === 0) return undefined;

  const puntosValidos = markers.filter(
    (m) => typeof m?.lat === "number" && typeof m?.lng === "number"
  );

  if (puntosValidos.length === 0) return undefined;

  const suma = puntosValidos.reduce(
    (acc, m) => ({ lat: acc.lat + m.lat, lng: acc.lng + m.lng }),
    { lat: 0, lng: 0 }
  );

  return {
    lat: suma.lat / puntosValidos.length,
    lng: suma.lng / puntosValidos.length,
  };
}


async function cargarCategoriasActivas(cargar) {
  try {
    const categorias = await cargar();
    return Array.isArray(categorias) ? categorias : [];
  } catch {
    return [];
  }
}

export default function TripDetailScreen({ navigation, route }) {
  const [initialTrip] = useState(() => tripInicialDesdeParams(route.params));

  useEffect(() => {
    if (!initialTrip?.id) return;
    const yaEsta =
      route.params?.trip === undefined && String(route.params?.tripId) === String(initialTrip.id);
    if (!yaEsta) navigation.setParams?.({ trip: undefined, tripId: initialTrip.id });
  }, []);

  const { width, isTablet } = useResponsive();
  const [trip, setTrip] = useState(initialTrip);
  const [sinConexion, setSinConexion] = useState(false);
  const [sincronizadoEn, setSincronizadoEn] = useState(null);
  const lock = useMemo(() => getTripLock(trip, new Date(), { sinConexion }), [trip, sinConexion]);
  const [activeTab, setActiveTab] = useState(() => tabValida(route.params?.initialTab));
  const [expandedDayId, setExpandedDayId] = useState(
    initialTrip?.cronograma[0]?.IdDiaCronograma ?? initialTrip?.cronograma[0]?.id ?? null
  );
  const [arrastrandoActividad, setArrastrandoActividad] = useState(false);


  const initialTabParam = route.params?.initialTab;
  const notificationTarget = route.params?.notificationTarget;
  const primerRenderTabRef = useRef(true);
  useEffect(() => {
    if (primerRenderTabRef.current) {
      primerRenderTabRef.current = false;
      return;
    }
    if (initialTabParam) setActiveTab(tabValida(initialTabParam));
    if (notificationTarget?.gastosView) setGastosView(notificationTarget.gastosView);
  }, [initialTabParam, notificationTarget]);
  const [votacionesActivas, setVotacionesActivas] = useState([]);
  const [loadingVotaciones, setLoadingVotaciones] = useState(false);
  const [votacionesError, setVotacionesError] = useState("");
  const [votandoId, setVotandoId] = useState(null);
  const [cancelandoId, setCancelandoId] = useState(null);
  const [votosSeleccionados, setVotosSeleccionados] = useState({});
  const [cambiandoVotoId, setCambiandoVotoId] = useState(null);
  const [eligiendoGanadoraId, setEligiendoGanadoraId] = useState(null); 
  const [resultadosPorVotacion, setResultadosPorVotacion] = useState({});
  const votacionesVisibles = useMemo(
    () =>
      votacionesActivas.filter((v) => {
        if (v.Estado !== "cancelada") return true;
        const resultado = resultadosPorVotacion[v.IdVotacion];
        if (!resultado || resultado.error) return true;
        return resultado.TotalVotos !== 0;
      }),
    [votacionesActivas, resultadosPorVotacion]
  );
  const [participantSearch, setParticipantSearch] = useState("");
  const [userOptions, setUserOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [mutatingParticipants, setMutatingParticipants] = useState(false);
  const [participantMessage, setParticipantMessage] = useState("");
  const [activityModalDay, setActivityModalDay] = useState(null);
  const [trasladoModal, setTrasladoModal] = useState(null);
  const [showAddGastoModal, setShowAddGastoModal] = useState(false);
  const [showCrearVotacionModal, setShowCrearVotacionModal] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showOptionsMenu, setShowOptionsMenu] = useState(false);
  const [activityEditMessage, setActivityEditMessage] = useState("");
  const [settlement, setSettlement] = useState(null);
  const [loadingSettlement, setLoadingSettlement] = useState(false);
  const [settlementError, setSettlementError] = useState("");
  const [documentos, setDocumentos] = useState([]);
  const [categoriasDocumentos, setCategoriasDocumentos] = useState([]);
  const [loadingDocumentos, setLoadingDocumentos] = useState(false);
  const [showAddDocumentModal, setShowAddDocumentModal] = useState(false);
  const [tareaDocumento, setTareaDocumento] = useState(null);
  const [documentoAEditar, setDocumentoAEditar] = useState(null);
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [infoItemToEdit, setInfoItemToEdit] = useState(null);
  const [documentosError, setDocumentosError] = useState("");
  const [categoriaDocFiltro, setCategoriaDocFiltro] = useState(ID_TODAS);
  const [repositorioItems, setRepositorioItems] = useState([]);
  const [loadingRepositorio, setLoadingRepositorio] = useState(false);
  const [repositorioError, setRepositorioError] = useState("");
  const [eliminandoItemId, setEliminandoItemId] = useState(null);
  const [descargandoDocId, setDescargandoDocId] = useState(null);
  const [eliminandoDocId, setEliminandoDocId] = useState(null);
  const [idsOffline, setIdsOffline] = useState([]);
  const [guardandoOfflineId, setGuardandoOfflineId] = useState(null);
  const [visorOffline, setVisorOffline] = useState(null);
  const [updatingTransferId, setUpdatingTransferId] = useState(null);
  const [gastoParaEliminar, setGastoParaEliminar] = useState(null);
  const socketRef = useRef(null);
  const pendingEditRef = useRef(null);
  const [itinerarioView, setItinerarioView] = useItinerarioViewPreference();

  const scrollRef = useRef(null);
  const gastosCardRef = useRef(null);
  const documentosCardRef = useRef(null);
  const informacionCardRef = useRef(null);
  const checklistsCardRef = useRef(null);
  const invitePanelRef = useRef(null);
  const pendingCenterGastos = useRef(false);

  const [keyboardInset, setKeyboardInset] = useState(0);

  const [sugerenciasPorDia, setSugerenciasPorDia] = useState({});
  const [sugerenciasDayId, setSugerenciasDayId] = useState(null);
  const [sugerenciasFranja, setSugerenciasFranja] = useState(null);
  const [showSugerenciasModal, setShowSugerenciasModal] = useState(false);
  const [showDiasLibresModal, setShowDiasLibresModal] = useState(false);
  const [showExportar, setShowExportar] = useState(false);

  const cargarSugerencias = useCallback(async () => {
    if (!trip?.id) return;
    try {
      const data = await getActivitySuggestions(trip.id);
      const agrupadas = {};
      (Array.isArray(data) ? data : []).forEach((sugerencia) => {
        if (!agrupadas[sugerencia.IdDiaCronograma]) agrupadas[sugerencia.IdDiaCronograma] = [];
        agrupadas[sugerencia.IdDiaCronograma].push(sugerencia);
      });
      setSugerenciasPorDia(agrupadas);
    } catch (error) {
      console.warn("No se pudieron cargar las sugerencias de actividades:", error?.message);
    }
  }, [trip?.id]);

  useEffect(() => {
    if (activeTab === "itinerario") {
      cargarSugerencias();
    }
  }, [activeTab, cargarSugerencias]);


  function abrirSugerencias(dayId, franja = null) {
    if (!lock.canEdit("itinerario")) return;
    setSugerenciasDayId(dayId);
    setSugerenciasFranja(franja);
    setShowSugerenciasModal(true);
  }

  function cerrarSugerencias() {
    setShowSugerenciasModal(false);
    setSugerenciasFranja(null);
  }


  function handleVotacionDesdeSugerencias(votacion) {
    if (votacion) {
      setVotacionesActivas((prev) => [
        votacion,
        ...prev.filter((v) => v.IdVotacion !== votacion.IdVotacion),
      ]);
    }
    cargarSugerencias();
  }

  const [comprobanteViendo, setComprobanteViendo] = useState(null);
  const [descargandoComprobanteId, setDescargandoComprobanteId] = useState(null);
  const { width: winW, height: winH } = useWindowDimensions();
  const [comprobanteError, setComprobanteError] = useState(false);

  useEffect(() => {
    setComprobanteError(false);
  }, [comprobanteViendo]);

  async function handleDescargarComprobante(gasto) {
    try {
      setDescargandoComprobanteId(gasto.IdGasto);
      await downloadTripDocument(trip.id, gasto.IdDocumentoComprobante, gasto.NombreComprobante);
      avisar(
        "Descarga completa",
        Platform.OS === "web"
          ? "El comprobante se descargó correctamente."
          : "El comprobante se guardó en tu dispositivo."
      );
    } catch (error) {
      avisar("Error", error.message || "No se pudo descargar el comprobante. Intentá nuevamente.");
    } finally {
      setDescargandoComprobanteId(null);
    }
  }

  useEffect(() => {
    const isIos = Platform.OS === "ios";
    const showSubscription = Keyboard.addListener(
      isIos ? "keyboardWillShow" : "keyboardDidShow",
      (event) => {
        const keyboardTop = event.endCoordinates?.screenY;
        const scroller = scrollRef.current;
        if (keyboardTop == null || typeof scroller?.measureInWindow !== "function") return;

        scroller.measureInWindow((_x, y, _width, height) => {
          const statusBar = Platform.OS === "android" ? StatusBar.currentHeight ?? 0 : 0;
          setKeyboardInset(Math.max(0, y + statusBar + height - keyboardTop));
        });
      }
    );
    const hideSubscription = Keyboard.addListener(
      isIos ? "keyboardWillHide" : "keyboardDidHide",
      () => setKeyboardInset(0)
    );

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  function mostrarBuscadorInvitar() {
    if (Platform.OS !== "web") return;
    if (tecladoUnificado()) return;
    setTimeout(() => {
      if (scrollRef.current && invitePanelRef.current) {
        centerInScroll(scrollRef.current, invitePanelRef.current, { align: "top", margin: spacing.sm });
      }
    }, 300);
  }

  function centerGastosCardTop() {
    if (scrollRef.current && gastosCardRef.current) {
      centerInScroll(scrollRef.current, gastosCardRef.current, { align: "top", margin: spacing.sm });
    }
  }

  function handleGastosViewChange(view) {
    Keyboard.dismiss();
    setGastosView(view);
    pendingCenterGastos.current = true;
    setTimeout(() => {
      if (!pendingCenterGastos.current) return;
      pendingCenterGastos.current = false;
      centerGastosCardTop();
    }, 300);
  }

  function handleGastosCardLayout() {
    if (!pendingCenterGastos.current) return;
    pendingCenterGastos.current = false;
    centerGastosCardTop();
  }

  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [nuevoAdminId, setNuevoAdminId] = useState(null);
  const [transfiriendoAdministracion, setTransfiriendoAdministracion] = useState(false);
  const transferenciaPendienteRef = useRef(false);
  const [leavingTrip, setLeavingTrip] = useState(false);

  const [checklists, setChecklists] = useState([]);
  const [categoriasChecklist, setCategoriasChecklist] = useState([]);
  const [loadingChecklists, setLoadingChecklists] = useState(false);
  const [checklistsError, setChecklistsError] = useState("");
  const [showCrearChecklistModal, setShowCrearChecklistModal] = useState(false);
  const [checklistAEditar, setChecklistAEditar] = useState(null);
  const [eliminandoChecklistId, setEliminandoChecklistId] = useState(null);
  const [categoriaChecklistFiltro, setCategoriaChecklistFiltro] = useState(ID_TODAS_CHECKLIST);

  const isUserAdmin = useMemo(() => {
    if (!currentUser || !trip?.admin) return false;
    return String(currentUser.id) === String(trip.admin.id);
  }, [currentUser, trip?.admin]);

  const eligibleNewAdmins = useMemo(() => {
    if (!trip?.participants || !currentUser) return [];

    return trip.participants.filter(
      (participant) =>
        String(participant.id ?? participant.IdUsuario) !== String(currentUser.id) &&
        (participant.status ?? participant.Status) === "aceptado"
    );
  }, [trip?.participants, currentUser]);

  const handleLeaveTripPress = () => {
    if (trip?.status && trip.status !== "activo") {
      avisar(
        "Acción no permitida",
        "No puedes abandonar un viaje que no está activo."
      );
      return;
    }

    if (isUserAdmin && eligibleNewAdmins.length > 0) {
      setNuevoAdminId(null);
      setShowLeaveModal(true);
      return;
    }

    confirmar(
      "Abandonar viaje",
      "¿Estás seguro de que querés abandonar este viaje?",
      () => ejecutarSalidaViaje()
    );
  };

  const ejecutarSalidaViaje = async (adminId = null) => {
    const administradorNuevo = adminId || nuevoAdminId;

    if (isUserAdmin && eligibleNewAdmins.length > 0 && !administradorNuevo) {
      avisar(
        "Atención",
        "Debés seleccionar un nuevo administrador antes de abandonar el viaje."
      );
      return;
    }

    try {
      setLeavingTrip(true);

      const response = await leaveTrip(trip.id, {
        confirmar: true,
        nuevoAdministradorId:
          isUserAdmin && administradorNuevo ? Number(administradorNuevo) : null,
      });

      setShowLeaveModal(false);
      setNuevoAdminId(null);

      if (socketRef.current) {
        socketRef.current.onclose = null;
        socketRef.current.close();
        socketRef.current = null;
      }

      setTrip((prev) => ({
        ...prev,
        hasLeft: true,
      }));

      avisar("¡Listo!", response?.message || "Has abandonado el viaje correctamente.");
      loadTripDetail();
    } catch (error) {
      avisar(
        "No se pudo abandonar el viaje",
        error.message || "Ocurrió un problema al intentar abandonar el viaje."
      );
    } finally {
      setLeavingTrip(false);
    }
  };

  function enviarMensajeWebSocket(mensaje) {
    if (socketRef.current?.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify(mensaje));
      return true;
    }
    return false;
  }

  function finalizarEdicionActividad(activityId) {
    enviarMensajeWebSocket({
      tipo: "finalizar_edicion",
      idActividad: activityId,
    });
  }

  useEffect(() => {
    async function loadCurrentUser() {
      try {
        const me = await getCurrentUser();
        setCurrentUser(me);
      } catch {
        setCurrentUser(null);
      }
    }
    loadCurrentUser();
  }, []);

  useEffect(() => {
    votacionesActivas.forEach(async (v) => {
      const finalizada = v.Estado
        ? v.Estado === "cerrada" || v.Estado === "cancelada"
        : new Date(v.FechaCierre) < new Date();

      if (finalizada) {
        if (resultadosPorVotacion[v.IdVotacion]) return;
        try {
          const data = await getResultadosVotacion(v.IdVotacion);
          setResultadosPorVotacion((prev) => ({ ...prev, [v.IdVotacion]: data }));
        } catch (error) {
          setResultadosPorVotacion((prev) => ({
            ...prev,
            [v.IdVotacion]: {
              error: error.message || "No se pudieron cargar los resultados.",
            },
          }));
        }
        return;
      }

      if (v.YaVoto) {
        try {
          const data = await getProgresoVotacion(v.IdVotacion);
          setResultadosPorVotacion((prev) => ({ ...prev, [v.IdVotacion]: data }));
        } catch (error) {}
      }
    });
  }, [votacionesActivas]);

  const pendingTransfers = useMemo(
    () => settlement?.Transferencias?.filter((item) => item.Estado === "pendiente") ?? [],
    [settlement]
  );
  const myTransfersToAct = useMemo(() => {
    if (!currentUser || !settlement?.ResumenParticipantes) return 0;
    const me = settlement.ResumenParticipantes.find(
      (item) => String(item.IdUsuario) === String(currentUser.id)
    );
    if (!me) return 0;
    return (settlement.Transferencias ?? []).filter(
      (item) =>
        (item.IdParticipanteDeudor === me.IdParticipanteViaje && item.Estado === "pendiente") ||
        (item.IdParticipanteAcreedor === me.IdParticipanteViaje && item.Estado === "informada")
    ).length;
  }, [currentUser, settlement]);

  const totalPendienteLiquidacion = useMemo(
    () => pendingTransfers.reduce((acc, item) => acc + Number(item.Monto ?? 0), 0),
    [pendingTransfers]
  );

  const [gastosView, setGastosView] = useState(
    () => route.params?.notificationTarget?.gastosView ?? "gastos"
  );
  const [expenses, setExpenses] = useState([]);
  const [expenseCategories, setExpenseCategories] = useState([]);
  const [expensesLoading, setExpensesLoading] = useState(false);
  const [expensesError, setExpensesError] = useState("");
  const [deletingExpenseId, setDeletingExpenseId] = useState(null);
  const [detalleGasto, setDetalleGasto] = useState(null); 
  const [gastoEnEdicion, setGastoEnEdicion] = useState(null);
  const detalleGastoIdRef = useRef(null);

  const loadExpenses = useCallback(async () => {
    if (!initialTrip?.id) return;
    try {
      setExpensesLoading(true);
      setExpensesError("");
      const [data, categorias] = await Promise.all([
        getTripExpenses(initialTrip.id),
        getExpenseCategories().catch(() => []),
      ]);
      setExpenses(Array.isArray(data) ? data : []);
      if (Array.isArray(categorias) && categorias.length) setExpenseCategories(categorias);
    } catch (error) {
      setExpensesError("No pudimos cargar los gastos del viaje.");
    } finally {
      setExpensesLoading(false);
    }
  }, [initialTrip?.id]);

  useEffect(() => {
    if (activeTab === "gastos") {
      loadExpenses();
    }
  }, [activeTab, loadExpenses]);

  async function ejecutarBorradoGasto(gastoId, eliminarComprobante = false) {
    try {
      setGastoParaEliminar(null);
      setDeletingExpenseId(gastoId);
      const resultado = await deleteExpense(gastoId, { eliminarComprobante });
      await Promise.all([loadExpenses(), loadSettlement()]);

      if (resultado?.ComprobanteEliminado) {
        avisar("Gasto y comprobante eliminados", "Se eliminaron el gasto y su comprobante del repositorio.");
        if (activeTab === "docs") loadDocumentos();
      } else if (resultado?.MotivoComprobanteConservado === "NO_ES_DUENO") {
        avisar("Gasto eliminado", "El gasto se eliminó, pero el comprobante se conservó en el repositorio porque fue subido por otro usuario.");
      } else if (resultado?.MotivoComprobanteConservado === "VIAJE_FINALIZADO") {
        avisar("Gasto eliminado", "El gasto se eliminó, pero el comprobante se conservó porque el viaje ya finalizó.");
      } else {
        avisar("Gasto eliminado", "El gasto se eliminó correctamente.");
      }
    } catch (error) {
      avisar(
        "No se pudo eliminar",
        error.message || "No se pudo eliminar el gasto. Intentá nuevamente."
      );
    } finally {
      setDeletingExpenseId(null);
    }
  }

  const cargarDetalleGasto = useCallback(async (idGasto, { silencioso = false } = {}) => {
    detalleGastoIdRef.current = idGasto;
    if (!silencioso) {
      setDetalleGasto({ id: idGasto, gasto: null, loading: true, error: "" });
    }
    try {
      const gasto = await getExpenseDetail(idGasto);
      if (detalleGastoIdRef.current !== idGasto) return null;
      setDetalleGasto({ id: idGasto, gasto, loading: false, error: "" });
      return gasto;
    } catch (error) {
      if (detalleGastoIdRef.current !== idGasto) return null;
      if (!silencioso) {
        setDetalleGasto({
          id: idGasto,
          gasto: null,
          loading: false,
          error: error.message || "No se pudo cargar el gasto.",
        });
      }
      return null;
    }
  }, []);

  function cerrarDetalleGasto() {
    detalleGastoIdRef.current = null;
    setDetalleGasto(null);
  }

  function abrirDetalleGasto(gasto) {
    cargarDetalleGasto(gasto.IdGasto);
  }


  async function editarGasto(gastoOdetalle) {
    let detalle = gastoOdetalle;
    if (detalle?.PuedeEditar === undefined) {
      try {
        detalle = await getExpenseDetail(gastoOdetalle.IdGasto);
      } catch (error) {
        avisar("No se pudo abrir el gasto", error.message || "Intentá nuevamente.");
        return;
      }
    }
    if (!detalle.PuedeEditar) {
      avisar(
        "No podés editar este gasto",
        detalle.MotivoNoEditable || "Solo el creador del gasto o su pagador actual pueden editarlo."
      );
      return;
    }
    cerrarDetalleGasto();
    setGastoEnEdicion(detalle);
  }

  function eliminarGastoDesdeDetalle(detalle) {
    const gastoDeLaLista = expenses.find((item) => item.IdGasto === detalle.IdGasto);
    cerrarDetalleGasto();
    eliminarGasto(gastoDeLaLista ?? detalle);
  }

  async function eliminarGasto(gasto) {
    if (gasto.IdDocumentoComprobante) {
      setGastoParaEliminar(gasto);
    } else {
      confirmar(
        "Eliminar gasto",
        `¿Seguro que querés eliminar "${gasto.Nombre}"? Esta acción no se puede deshacer y actualizará los balances del viaje.`,
        () => ejecutarBorradoGasto(gasto.IdGasto, false)
      );
    }
  }

  const mySettlementBalance = useMemo(() => {
    if (!currentUser || !settlement?.ResumenParticipantes) return null;
    const mine = settlement.ResumenParticipantes.find(
      (item) => String(item.IdUsuario) === String(currentUser.id)
    );
    return mine ? Number(mine.BalancePendiente ?? 0) : null;
  }, [currentUser, settlement]);

  const cargarDetalleViaje = useCallback(async ({ silencioso = false } = {}) => {
    if (!initialTrip?.id) {
      setLoading(false);
      setLoadError("No se pudo resolver el viaje.");
      return false;
    }

    try {
      if (!silencioso) setLoading(true);
      setLoadError("");
      const detail = await getTripDetail(initialTrip.id);
      const sincronizado = guardarItinerarioOffline(detail);
      setTrip((current) => ({
        ...normalizeTrip(detail),
        image: detail.image ?? initialTrip.image,
      }));
      setSinConexion(false);
      setSincronizadoEn(sincronizado);
      return true;
    } catch (error) {
      if (esErrorDeRed(error)) {
        setSinConexion(true);
        const guardado = obtenerItinerarioOffline(initialTrip.id);
        if (guardado?.detalle) {
          setTrip((current) => ({
            ...normalizeTrip(guardado.detalle),
            image: guardado.detalle.image ?? current?.image ?? initialTrip.image,
          }));
          setSincronizadoEn(guardado.sincronizadoEn);
          return false;
        }
        setSincronizadoEn(null);
        setLoadError(offlineDisponible() ? MENSAJE_SIN_DATOS_OFFLINE : MENSAJE_SIN_CONEXION);
        return false;
      }
      setLoadError(error.message || "No se pudo cargar el detalle del viaje.");
      return false;
    } finally {
      if (!silencioso) setLoading(false);
    }
  }, [initialTrip?.id, initialTrip?.image]);


  const recargaViajeRef = useRef({ enCurso: null, pendiente: false });

  const loadTripDetail = useCallback(
    (opciones) => {
      const estado = recargaViajeRef.current;
      if (estado.enCurso) {
        estado.pendiente = true;
        return estado.enCurso;
      }
      const ejecutar = async () => {
        let resultado;
        do {
          estado.pendiente = false;
          resultado = await cargarDetalleViaje(opciones);
        } while (estado.pendiente);
        return resultado;
      };
      estado.enCurso = ejecutar().finally(() => {
        estado.enCurso = null;
      });
      return estado.enCurso;
    },
    [cargarDetalleViaje]
  );


  const timerRecargaRef = useRef(null);
  function programarRecargaViaje() {
    clearTimeout(timerRecargaRef.current);
    timerRecargaRef.current = setTimeout(() => loadTripDetail({ silencioso: true }), 400);
  }

  useEffect(() => onTripFinishedError(() => loadTripDetail()), [loadTripDetail]);

  useConexion(() => {
    if (!sinConexion) return;
    loadTripDetail();
    if (activeTab === "resumen" || activeTab === "docs") loadDocumentos();
  });

  const [miSaldo, setMiSaldo] = useState({ visible: false, data: null, loading: false, error: "" });
  const miSaldoVisibleRef = useRef(false);

  const cargarMiSaldo = useCallback(async () => {
    if (!initialTrip?.id) return;
    setMiSaldo((actual) => ({ ...actual, loading: true, error: "" }));
    try {
      const data = await getMySettlementBalance(initialTrip.id);
      setMiSaldo((actual) => ({ ...actual, data, loading: false }));
    } catch (error) {
      setMiSaldo((actual) => ({
        ...actual,
        loading: false,
        error: error.message || "No se pudo cargar el detalle de tu saldo.",
      }));
    }
  }, [initialTrip?.id]);

  function abrirMiSaldo() {
    miSaldoVisibleRef.current = true;
    setMiSaldo({ visible: true, data: null, loading: true, error: "" });
    cargarMiSaldo();
  }

  function cerrarMiSaldo() {
    miSaldoVisibleRef.current = false;
    setMiSaldo({ visible: false, data: null, loading: false, error: "" });
  }

  const loadSettlement = useCallback(async (opciones) => {
    if (!initialTrip?.id) return;
    const silencioso = opciones?.silencioso === true;

    try {
      if (!silencioso) setLoadingSettlement(true);
      setSettlementError("");
      const data = await getTripSettlement(initialTrip.id);
      setSettlement(data);
    } catch (error) {
      setSettlementError(error.message || "No se pudo cargar la liquidación del viaje.");
    } finally {
      if (!silencioso) setLoadingSettlement(false);
    }
  }, [initialTrip?.id]);

  async function loadDocumentos() {
    if (!initialTrip?.id) return;

    try {
      setLoadingDocumentos(true);
      setDocumentosError("");
      const [data, categorias] = await Promise.all([
        getTripDocuments(initialTrip.id),
        cargarCategoriasActivas(getDocumentCategories),
      ]);
      setDocumentos(data);
      if (categorias.length) setCategoriasDocumentos(categorias);
      setIdsOffline(listarDocumentosOffline(initialTrip.id).map((guardado) => guardado.idDocumento));
    } catch (error) {
      if (esErrorDeRed(error)) {
        setSinConexion(true);
        const guardados = listarDocumentosOffline(initialTrip.id);
        setIdsOffline(guardados.map((g) => g.idDocumento));
        if (guardados.length > 0) {
          setDocumentos(guardados.map((g) => g.documento).filter(Boolean));
        }
        return;
      }
      setDocumentosError(error.message || "No se pudieron cargar los documentos del viaje.");
    } finally {
      setLoadingDocumentos(false);
    }
  }

  async function loadRepositorio() {
    if (!initialTrip?.id) return;

    try {
      setLoadingRepositorio(true);
      setRepositorioError("");
      const data = await getRepositorioItems(initialTrip.id);
      setRepositorioItems(data);
    } catch (error) {
      setRepositorioError(error.message || "No se pudo cargar la información del repositorio.");
    } finally {
      setLoadingRepositorio(false);
    }
  }

  async function loadChecklists() {
    if (!initialTrip?.id) return;

    try {
      setLoadingChecklists(true);
      setChecklistsError("");
      const [data, categorias] = await Promise.all([
        getChecklists(initialTrip.id),
        cargarCategoriasActivas(getChecklistCategories),
      ]);
      setChecklists(data);
      if (categorias.length) setCategoriasChecklist(categorias);
    } catch (error) {
      setChecklistsError(error.message || "No se pudieron cargar los checklists del viaje.");
    } finally {
      setLoadingChecklists(false);
    }
  }

  async function handleToggleChecklist(checklist) {
    if (!lock.canEdit("checklist")) return;
    if (checklist.PuedeCompletar === false) return;

    const original = checklist;
    const nuevoEstado = !checklist.Completada;
    const reemplazar = (item) =>
      setChecklists((prev) => prev.map((c) => (c.IdChecklist === item.IdChecklist ? item : c)));

    reemplazar({ ...checklist, Completada: nuevoEstado });

    try {
      const respuesta = await toggleChecklistCompletada(trip.id, checklist.IdChecklist, nuevoEstado);
      if (respuesta?.item) reemplazar(respuesta.item);
      if (nuevoEstado) ofrecerSubirDocumento(respuesta?.item ?? { ...checklist, Completada: true });
    } catch (error) {
      reemplazar(original);
      avisar(
        error?.status === 403 ? "No podés marcar esta tarea" : "Error de conexión",
        error?.message || "No se pudo actualizar el estado de la tarea. Se restauró su estado original."
      );
      if (error?.status === 403 || error?.status === 404) loadChecklists();
    }
  }

  function ofrecerSubirDocumento(tarea) {
    ofrecerSubirDocumentoTarea({
      tripId: trip.id,
      tarea,
      puedeSubir: lock.canEdit("documentos"),
      onSubir: (sugerencia) => abrirSubidaDesdeTarea(tarea, sugerencia),
    });
  }

  function abrirSubidaDesdeTarea(tarea, sugerencia = null) {
    setTareaDocumento(datosSubidaDesdeTarea(tarea, sugerencia));
    setShowAddDocumentModal(true);
  }

  async function refrescarActividades() {
    try {
      const detail = await getTripDetail(initialTrip.id);
      setTrip((current) => ({ ...normalizeTrip(detail), image: detail.image ?? current?.image ?? initialTrip.image }));
    } catch {
    }
  }

  async function eliminarChecklist(checklist) {
    const ejecutar = async () => {
      try {
        setEliminandoChecklistId(checklist.IdChecklist);
        await deleteChecklist(trip.id, checklist.IdChecklist);
        setChecklists((prev) => prev.filter((c) => c.IdChecklist !== checklist.IdChecklist));
      } catch (error) {
        avisar("No se pudo eliminar", error.message || "Ocurrió un error al eliminar el checklist.");
      } finally {
        setEliminandoChecklistId(null);
      }
    };

    confirmar(
      "Eliminar checklist",
      `¿Seguro que querés eliminar "${checklist.Nombre}"? Esta acción no se puede deshacer.`,
      ejecutar
    );
  }

  async function copiarContenido(contenido) {
    try {
      await Clipboard.setStringAsync(contenido);
      avisar("Copiado", "El contenido se copió al portapapeles.");
    } catch (error) {
      avisar("Error", "No se pudo copiar el contenido.");
    }
  }

  async function eliminarItemRepositorio(item) {
    const ejecutar = async () => {
      try {
        setEliminandoItemId(item.IdItemRepositorio);
        await deleteRepositorioItem(trip.id, item.IdItemRepositorio);
        setRepositorioItems((prev) =>
          prev.filter((i) => i.IdItemRepositorio !== item.IdItemRepositorio)
        );
      } catch (error) {
        avisar("No se pudo eliminar", error.message || "Ocurrió un error al eliminar el ítem.");
      } finally {
        setEliminandoItemId(null);
      }
    };

    confirmar("Eliminar información", `¿Seguro que querés eliminar "${item.Titulo}"?`, ejecutar);
  }

  async function abrirDocumento(url) {
    try {
      await Linking.openURL(url);
    } catch (error) {
      appAlert("Error", "No se pudo abrir el documento. Intentá nuevamente.");
    }
  }

  function abrirDocumentoDelRepositorio(documento) {
    if (!sinConexion) {
      abrirDocumento(documento.UrlArchivo);
      return;
    }

    const guardado = listarDocumentosOffline(initialTrip?.id).find(
      (item) => item.idDocumento === documento.IdDocumento
    );

    if (!guardado) {
      avisar(
        "Sin conexión",
        "Este documento no está guardado en el dispositivo. Vas a poder abrirlo al recuperar la conexión."
      );
      return;
    }

    if (esImagen(documento.NombreArchivo)) {
      setVisorOffline({ uri: guardado.uri, nombre: documento.NombreArchivo });
      return;
    }

    if (Platform.OS === "web") {
      const pestania = window.open("", "_blank");
      fetch(guardado.uri)
        .then((r) => r.blob())
        .then((blob) => {
          const url = URL.createObjectURL(blob);
          if (pestania) pestania.location.href = url;
          else window.location.assign(url);
        })
        .catch(() => {
          pestania?.close();
          avisar("No se pudo abrir", "No se pudo abrir el documento guardado.");
        });
      return;
    }

    abrirPdfOffline(guardado.uri).catch(() =>
      avisar(
        "No se pudo abrir",
        "Revisá que tengas instalada una aplicación para ver archivos PDF."
      )
    );
  }

  async function handleAlternarOffline(documento) {
    if (idsOffline.includes(documento.IdDocumento)) {
      quitarDocumentoOffline(documento.IdDocumento);
      setIdsOffline((prev) => prev.filter((id) => id !== documento.IdDocumento));
      if (sinConexion) {
        setDocumentos((prev) => prev.filter((d) => d.IdDocumento !== documento.IdDocumento));
      }
      return;
    }

    try {
      setGuardandoOfflineId(documento.IdDocumento);
      await guardarDocumentoOffline({
        ...documento,
        IdViaje: documento.IdViaje ?? initialTrip.id,
      });
      setIdsOffline((prev) => [
        ...prev.filter((id) => id !== documento.IdDocumento),
        documento.IdDocumento,
      ]);
      avisar(
        "Disponible sin conexión",
        `"${documento.NombreArchivo}" quedó guardado en este dispositivo.`
      );
    } catch (error) {
      avisar(
        "No se pudo guardar",
        error?.code === "ESPACIO_INSUFICIENTE" || error?.code === "NO_DISPONIBLE"
          ? error.message
          : esErrorDeRed(error)
            ? "Necesitás conexión para guardar el documento en el dispositivo."
            : error?.message || "No se pudo guardar el documento. Intentá nuevamente."
      );
    } finally {
      setGuardandoOfflineId(null);
    }
  }

    async function guardarOfflineDocumentoSubido(documentoSubido, nombreArchivo) {
    try {
      let documento =
        documentoSubido?.IdDocumento && documentoSubido?.UrlArchivo ? documentoSubido : null;

      if (!documento) {
        const lista = await getTripDocuments(initialTrip.id);
        documento =
          (Array.isArray(lista) ? lista : []).find(
            (d) =>
              (documentoSubido?.IdDocumento && d.IdDocumento === documentoSubido.IdDocumento) ||
              d.NombreArchivo === nombreArchivo
          ) ?? null;
      }

      if (!documento) {
        return { offlineGuardado: false, errorOffline: "no se encontró el documento recién subido." };
      }

      await guardarDocumentoOffline({
        ...documento,
        IdViaje: documento.IdViaje ?? initialTrip.id,
      });
      setIdsOffline((prev) => [
        ...prev.filter((id) => id !== documento.IdDocumento),
        documento.IdDocumento,
      ]);
      return { offlineGuardado: true };
    } catch (error) {
      return {
        offlineGuardado: false,
        errorOffline: error?.message || "ocurrió un error al guardarlo en el dispositivo.",
      };
    }
  }

  async function handleDescargarDocumento(documento) {
    try {
      setDescargandoDocId(documento.IdDocumento);
      await downloadTripDocument(trip.id, documento.IdDocumento, documento.NombreArchivo);
      avisar(
        "Descarga completa",
        Platform.OS === "web"
          ? "El documento se descargó correctamente."
          : "El documento se guardó en tu dispositivo."
      );
    } catch (error) {
      avisar("Error", error.message || "No se pudo descargar el documento. Intentá nuevamente.");
    } finally {
      setDescargandoDocId(null);
    }
  }

  async function eliminarDocumento(documento) {
    const ejecutar = async () => {
      try {
        setEliminandoDocId(documento.IdDocumento);
        await deleteTripDocument(trip.id, documento.IdDocumento);
        quitarDocumentoOffline(documento.IdDocumento);
        setIdsOffline((prev) => prev.filter((id) => id !== documento.IdDocumento));

        setDocumentos((prev) => {
          const nuevosDocs = prev.filter((d) => d.IdDocumento !== documento.IdDocumento);
          const quedanEnCategoria = nuevosDocs.some(
            (d) => d.IdCategoriaDocumento === documento.IdCategoriaDocumento
          );
          setTimeout(() => {
            if (quedanEnCategoria) {
              avisar("Documento eliminado", "El documento se eliminó correctamente.");
            } else {
              avisar(
                "Documento eliminado",
                "Documento eliminado. La categoría quedó sin documentos y ya no se mostrará."
              );
              setCategoriaDocFiltro(ID_TODAS);
            }
          }, 150);
          return nuevosDocs;
        });
      } catch (error) {
        avisar("No se pudo eliminar", error.message || "Ocurrió un error al eliminar el documento.");
      } finally {
        setEliminandoDocId(null);
      }
    };

    confirmar(
      "Eliminar documento",
      `¿Seguro que querés eliminar "${documento.NombreArchivo}"? Esta acción no se puede deshacer.`,
      ejecutar
    );
  }

  useFocusEffect(
    useCallback(() => {
      loadTripDetail();
      if (
        activeTab === "resumen" ||
        activeTab === "gastos" ||
        activeTab === "grupo"
      ) {
        loadSettlement();
      }
      if (activeTab === "resumen" || activeTab === "docs") {
        loadDocumentos();
      }
    }, [activeTab, loadSettlement, loadTripDetail, trip?.hasLeft])
  );

  useEffect(() => {
    if (activeTab === "docs") {
      loadDocumentos();
      loadRepositorio();
    }
  }, [activeTab, initialTrip?.id]);

  useEffect(() => {
    if (activeTab === "checklist") {
      loadChecklists();
    }
  }, [activeTab, initialTrip?.id]);

  useEffect(() => {
    if (!trip?.id || trip?.hasLeft) return;

    let reconnectTimeout = null;
    let cancelado = false;

    async function conectar() {
      if (cancelado) return;
      try {
        const url = await getItinerarySocketUrl(trip.id);
        if (cancelado) return;
        socketRef.current = new WebSocket(url);

        socketRef.current.onmessage = (event) => {
          try {
            const mensaje = JSON.parse(event.data);

            if (mensaje.tipo === "documento_actualizado") {
              loadDocumentos();
              return;
            }


            if (mensaje.tipo === "gasto_actualizado") {
              loadExpenses();
              loadSettlement({ silencioso: true });
              if (miSaldoVisibleRef.current) cargarMiSaldo();
              if (detalleGastoIdRef.current === mensaje.idGasto) {
                cargarDetalleGasto(mensaje.idGasto, { silencioso: true });
              }
              return;
            }
            if (mensaje.tipo === "gasto_eliminado") {
              loadExpenses();
              loadSettlement({ silencioso: true });
              if (miSaldoVisibleRef.current) cargarMiSaldo();
              if (detalleGastoIdRef.current === mensaje.idGasto) {
                cerrarDetalleGasto();
              }
              return;
            }
            if (mensaje.tipo === "liquidacion_actualizada") {
              loadSettlement({ silencioso: true });
              if (miSaldoVisibleRef.current) cargarMiSaldo();
              return;
            }
            if (mensaje.tipo === "edicion_gasto_iniciada" || mensaje.tipo === "edicion_gasto_liberada") {
              if (detalleGastoIdRef.current === mensaje.idGasto) {
                cargarDetalleGasto(mensaje.idGasto, { silencioso: true });
              }
              return;
            }

            if (mensaje.tipo === "checklist_actualizado") {
              loadChecklists();
              return;
            }

            if (mensaje.tipo === "edicion_rechazada") {
              setActivityEditMessage(mensaje.mensaje);
              pendingEditRef.current = null;
              return;
            }
            if (mensaje.tipo === "edicion_concedida") {
              const actividadPendiente = pendingEditRef.current;
              if (actividadPendiente?.activity?.traslado) {
                setTrasladoModal({
                  actividad: actividadPendiente.activity,
                  dayId: actividadPendiente.id,
                });
                pendingEditRef.current = null;
              } else if (actividadPendiente) {
                setActivityModalDay(actividadPendiente);
                pendingEditRef.current = null;
              }
              return;
            }
            if (mensaje.tipo === "votacion_actualizada") {
              loadVotaciones();
              cargarSugerencias();
              return;
            }
            if (mensaje.tipo === "sugerencias_actualizadas") {
              cargarSugerencias();
              return;
            }
            if (mensaje.tipo === "edicion_finalizada") {
              return;
            }
            if (mensaje.tipo === "usuario_anonimizado") {
              programarRecargaViaje();
              loadDocumentos();
              loadVotaciones();
              loadRepositorio();
              loadSettlement();
              return;
            }
            if (mensaje.tipo === "administracion_transferida") {
              setGroupView("participantes");
              setShowInvitePanel(false);
              setSentInvitations([]);
              programarRecargaViaje();
              return;
            }
            if (mensaje.tipo === "ruta_eliminada") {
              setActivityFeedback({
                success: false,
                message:
                  "La ruta automática de ese día se eliminó porque quedaron menos de dos actividades con ubicación cargada.",
              });
              programarRecargaViaje();
              return;
            }
            programarRecargaViaje();
          } catch (error) {
            console.error("Error procesando mensaje WebSocket:", error);
          }
        };

        socketRef.current.onclose = () => {
          if (!cancelado) {
            reconnectTimeout = setTimeout(conectar, 3000);
          }
        };

        socketRef.current.onerror = () => {
          socketRef.current?.close();
        };
      } catch {
        if (!cancelado) {
          reconnectTimeout = setTimeout(conectar, 3000);
        }
      }
    }

    conectar();

    return () => {
      cancelado = true;
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
      clearTimeout(timerRecargaRef.current);
      socketRef.current?.close();
    };
  }, [trip?.id, trip?.hasLeft]);

  const itinerarioDias = useMemo(() => {
    let diasBase = [];

    if (trip?.cronograma && trip.cronograma.length > 0) {
      diasBase = trip.cronograma;
    } else if (trip?.startDate && trip?.endDate) {
      const inicio = new Date(`${trip.startDate}T12:00:00`);
      const fin = new Date(`${trip.endDate}T12:00:00`);

      if (!isNaN(inicio.getTime()) && !isNaN(fin.getTime())) {
        const diferenciaTiempo = fin.getTime() - inicio.getTime();
        const totalDias = Math.ceil(diferenciaTiempo / (1000 * 60 * 60 * 24)) + 1;

        for (let i = 0; i < totalDias; i += 1) {
          const fechaActual = new Date(inicio);
          fechaActual.setDate(inicio.getDate() + i);

          const año = fechaActual.getFullYear();
          const mes = String(fechaActual.getMonth() + 1).padStart(2, "0");
          const dia = String(fechaActual.getDate()).padStart(2, "0");

          diasBase.push({
            id: `fallback-day-${i + 1}`,
            indiceDia: i + 1,
            fecha: `${año}-${mes}-${dia}`,
            actividades: [],
          });
        }
      }
    }

    return diasBase.map((day, index) => {
      const dayId = day.id ?? day.IdDiaCronograma;
      const dayIndex = day.indiceDia ?? day.IndiceDia ?? index + 1;
      const fechaRaw = day.fecha ?? day.Fecha;

      const actividadesBackend = (day.actividades ?? day.Actividades ?? []).map((act) => {
        const horaInicio = (act.horaInicio ?? act.HoraInicio)?.slice(0, 5);
        const horaFin = (act.horaFin ?? act.HoraFin)?.slice(0, 5);
        return {
          id: act.idActividad ?? act.IdActividad,
          idLugarInteres: act.idLugarInteres ?? act.IdLugarInteres ?? null,
          idLugarInteresViaje: act.idLugarInteresViaje ?? act.IdLugarInteresViaje ?? null,
          lugarInteres: act.lugarInteres ?? act.LugarInteres ?? null,
          horaInicio,
          horaFin,
          time: `${horaInicio} - ${horaFin}`,
          title: act.nombre ?? act.Nombre,
          note: act.descripcion ?? act.Descripcion,
          icon: act.icono ?? act.Icono ?? "location-dot",
          tipoAdvertenciaHorario: act.tipoAdvertenciaHorario ?? act.TipoAdvertenciaHorario ?? null,
          advertenciaHorario: act.advertenciaHorario ?? act.AdvertenciaHorario ?? null,
          tareasEntradasPendientes: act.tareasEntradasPendientes ?? act.TareasEntradasPendientes ?? [],
          documentosReserva: act.documentosReserva ?? act.DocumentosReserva ?? [],
          traslado: act.traslado ?? act.Traslado ?? null,
        };
      });
      const actividades = day.items ?? actividadesBackend;

      return {
        dayId,
        dayIndex,
        fechaRaw,
        dayDateText: formatDayDate(fechaRaw),
        dayDateTextCorta: formatDayDateCorta(fechaRaw),
        actividades,
        ruta: normalizeRuta(day.ruta ?? day.Ruta ?? null),
        rutas: (day.rutas ?? day.Rutas ?? []).map(normalizeRuta),
      };
    });
  }, [trip?.cronograma, trip?.startDate, trip?.endDate]);


  const recorridoArmado =
    (trip?.destinations?.length ?? 0) > 1 &&
    trip.destinations.every((destino) => destino.noches !== null && destino.noches !== undefined);
  const fotosDestinos = useFotosDestinos(trip?.destinations, recorridoArmado);

  const itinerarioConDestinos = useMemo(
    () =>
      agregarDestinosADias(itinerarioDias, trip?.destinations ?? [], trip?.startDate, trip?.endDate, {
        tramos: trip?.traslados,
        fotos: fotosDestinos,
      }),
    [itinerarioDias, trip?.destinations, trip?.startDate, trip?.endDate, trip?.traslados, fotosDestinos]
  );
  const accesosDestino = itinerarioConDestinos.accesos;

  const diaParaSugerir = useMemo(() => {
    const hoy = hoyLocalISO();
    const noPasado = (d) => !d.fechaRaw || String(d.fechaRaw).slice(0, 10) >= hoy;
    const candidatos = itinerarioDias.filter((d) => Number.isInteger(d.dayId));
    const expandido = candidatos.find((d) => d.dayId === expandedDayId);
    if (expandido && noPasado(expandido)) return expandido;
    return candidatos.find(noPasado) ?? null;
  }, [itinerarioDias, expandedDayId]);

  const cantDiasLibres = useMemo(() => {
    const hoy = hoyLocalISO();
    return itinerarioDias.filter(
      (d) =>
        Number.isInteger(d.dayId) &&
        (!d.fechaRaw || String(d.fechaRaw).slice(0, 10) >= hoy) &&
        (d.actividades?.length ?? 0) === 0
    ).length;
  }, [itinerarioDias]);

  async function loadVotaciones() {
    if (!trip?.id) return;
    try {
      setLoadingVotaciones(true);
      setVotacionesError("");
      const data = await getVotaciones(trip.id);
      setVotacionesActivas(data);
    } catch (error) {
      setVotacionesError(error.message || "No se pudieron cargar las votaciones.");
    } finally {
      setLoadingVotaciones(false);
    }
  }


  useEffect(() => {
    loadVotaciones();
  }, [trip?.id, trip?.status]);

  useEffect(() => {
    if (!trip || trip?.hasLeft) return;
    const timeoutId = setTimeout(async () => {
      if (!participantSearch.trim()) {
        setUserOptions([]);
        return;
      }
      try {
        const users = await getUsers(participantSearch, 8);
        setUserOptions(users);
      } catch {
        setUserOptions([]);
      }
    }, 250);

    return () => clearTimeout(timeoutId);
  }, [participantSearch, trip]);

  useEffect(() => {
    async function precargarDatosOffline() {
      if (!trip?.id) return;

      try {
        const [participantes, categorias] = await Promise.all([
          getTripParticipants(trip.id),
          getExpenseCategories(),
        ]);

        guardarParticipantesEnCache(trip.id, participantes);
        guardarCategoriasEnCache(categorias);

        if (participantes) {
          setTrip((prev) => ({
            ...prev,
            participants: prev?.participants?.length ? prev.participants : participantes,
            participantUserIds: prev?.participantUserIds?.length
              ? prev.participantUserIds
              : participantes.map((p) => p.id ?? p.IdUsuario ?? p.Id),
          }));
        }
      } catch (error) {
        console.log("No se pudieron precargar datos offline del viaje:", error);
      }
    }
    precargarDatosOffline();
  }, [trip?.id]);

  const normalizedSearch = participantSearch.trim().toLowerCase();

  const isAdmin = useMemo(() => {
    if (!currentUser || !trip?.admin) return false;
    return String(currentUser.id) === String(trip.admin.id);
  }, [currentUser, trip?.admin]);

  const selectableUsers = useMemo(() => {
    if (!trip) return [];
    return userOptions.filter((user) => !trip.participantUserIds.includes(user.id));
  }, [trip, userOptions]);

  const canInviteExternal = useMemo(() => {
    if (!trip) return false;
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(normalizedSearch)) return false;
    if (trip.invitedEmails.includes(normalizedSearch)) return false;
    return !selectableUsers.some((user) => user.email.toLowerCase() === normalizedSearch);
  }, [normalizedSearch, selectableUsers, trip]);

  const participantItems = useMemo(() => {
    if (!trip) return [];
    const registered = (trip.participants || []).map((user) => {
      const nombreCompleto =
        user.nombreCompleto ||
        user.name ||
        (user.Nombre && user.Apellido ? `${user.Nombre} ${user.Apellido}` : null) ||
        user.Nombre ||
        "Usuario";

      return {
        key: `user-${user.id ?? user.IdUsuario}`,
        kind: "registered",
        id: user.id ?? user.IdUsuario,
        nombreCompleto: nombreCompleto,
        nombreUsuario: user.nombreUsuario ?? user.NombreUsuario ?? "",
        email: user.email ?? user.Email,
        fotoUrl: user.fotoUrl ?? user.FotoUrl ?? "",
        role: user.role ?? user.Role ?? "",
        status: user.status ?? user.Status ?? "aceptado",
      };
    });

    const invited = (trip.externalInvitations || []).map((invitation) => ({
      key: `invite-${invitation.email}`,
      kind: "external",
      nombreCompleto: invitation.email.split("@")[0],
      email: invitation.email,
      fotoUrl: "",
      status: invitation.status,
    }));

    return [...registered, ...invited];
  }, [trip?.externalInvitations, trip?.participants]);

  const participantesActivos = useMemo(() => {
    return participantItems.filter((p) => p.status === "aceptado" || !p.status);
  }, [participantItems]);

  const invitadosPendientes = useMemo(() => {
    return participantItems.filter((p) => p.status === "invitado");
  }, [participantItems]);

  const [groupView, setGroupView] = useState("participantes");
  const [showInvitePanel, setShowInvitePanel] = useState(false);
  const canInviteToGroup = isAdmin && lock.canEdit("participantes") && !transfiriendoAdministracion;

  const groupMembersForViewer = useMemo(
    () => [...participantesActivos, ...invitadosPendientes],
    [participantesActivos, invitadosPendientes]
  );

  const [sentInvitations, setSentInvitations] = useState([]);
  const [sentInvitationsLoading, setSentInvitationsLoading] = useState(false);
  const [sentInvitationsError, setSentInvitationsError] = useState("");

  const pendingSentInvitationsCount = useMemo(
    () => sentInvitations.filter((invitation) => invitation.status === "pendiente").length,
    [sentInvitations]
  );

  const loadSentInvitations = useCallback(async () => {
    if (!trip?.id || !isAdmin) return;
    try {
      setSentInvitationsLoading(true);
      setSentInvitationsError("");
      const data = await getSentInvitations(trip.id);
      setSentInvitations(Array.isArray(data) ? data : []);
    } catch (error) {
      setSentInvitationsError("No pudimos cargar las invitaciones enviadas.");
    } finally {
      setSentInvitationsLoading(false);
    }
  }, [trip?.id, isAdmin]);

  useEffect(() => {
    if (activeTab === "grupo" && isAdmin) {
      loadSentInvitations();
    }
  }, [activeTab, isAdmin, loadSentInvitations, trip?.participants]);

  function handleCancelSentInvitation(invitation) {
    if (!lock.canEdit("participantes") || !trip?.id) return;
    const porCorreo = invitation.tipo === "correo";
    const destinatario = porCorreo ? invitation.email : `@${invitation.nombreUsuario}`;
    confirmar(
      "Cancelar invitación",
      `¿Seguro que querés cancelar la invitación de ${destinatario}?`,
      async () => {
        try {
          setMutatingParticipants(true);
          const resultado = porCorreo
            ? await removeTripExternalInvitation(trip.id, invitation.email)
            : await cancelSentInvitation(trip.id, invitation.userId);
          avisar("Invitación cancelada", resultado?.message || "Invitación cancelada correctamente");
          await loadTripDetail();
        } catch (error) {
          avisar("No se pudo cancelar", error.message || "No se pudo cancelar la invitación.");
          await loadSentInvitations();
        } finally {
          setMutatingParticipants(false);
        }
      }
    );
  }


  function handleResendInvitation(invitation) {
    if (!lock.canEdit("participantes") || !trip?.id) return;
    confirmar(
      "Volver a invitar",
      `@${invitation.nombreUsuario} rechazó la invitación. ¿Querés enviársela de nuevo?`,
      async () => {
        try {
          setMutatingParticipants(true);
          const resultado = await addTripParticipant(trip.id, { userId: invitation.userId });
          avisar("Invitación reenviada", resultado?.message || "Invitación reenviada correctamente");
          await loadTripDetail();
        } catch (error) {
          avisar("No se pudo reenviar", error.message || "No se pudo reenviar la invitación.");
          await loadSentInvitations();
        } finally {
          setMutatingParticipants(false);
        }
      }
    );
  }

  const tripSummaryMetrics = useMemo(() => {
    let noches = 0;
    let diasFaltan = 0;
    let yaComenzo = false;
    let estaFinalizado = false;

    const tripStatus = String(trip?.status ?? "activo").toLowerCase();
    estaFinalizado = ["finalizado", "cancelado", "eliminado"].includes(tripStatus);

    if (trip?.startDate && trip?.endDate) {
      const start = new Date(`${trip.startDate}T00:00:00`);
      const end = new Date(`${trip.endDate}T00:00:00`);
      const hoy = new Date();
      hoy.setHours(0, 0, 0, 0);

      const diffNoches = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
      noches = diffNoches > 0 ? diffNoches : 1;

      const diffFaltan = Math.ceil((start.getTime() - hoy.getTime()) / (1000 * 60 * 60 * 24));
      diasFaltan = diffFaltan;
      yaComenzo = diffFaltan <= 0;

      if (end < hoy || tripStatus === "finalizado" || tripStatus === "cancelado") {
        estaFinalizado = true;
        yaComenzo = true;
      }
    }

    const cantGastos =
      settlement?.TotalGastosRegistrados ?? (settlement?.Gastos?.length || 0);
    const totalGastadoMonto = settlement?.TotalGastosViaje ?? 0;
    const cantDocs = documentos?.length || 0;

    const votacionesPendientes = votacionesActivas.filter(
      (v) => v.Estado === "abierta" && !v.YaVoto
    ).length;

    let avance = 20;
    if (cantGastos > 0) avance += 25;
    if (cantDocs > 0) avance += 25;
    if (participantesActivos.length > 1) avance += 30;
    avance = Math.min(avance, 100);

    return {
      noches,
      diasFaltan,
      yaComenzo,
      estaFinalizado,
      cantGastos,
      totalGastadoMonto,
      cantDocs,
      votacionesPendientes,
      avance,
    };
  }, [
    trip?.status,
    trip?.startDate,
    trip?.endDate,
    settlement,
    documentos,
    votacionesActivas,
    participantesActivos,
  ]);

  const checklistStats = useMemo(() => {
    const delGrupo = checklists.filter((c) => !c.EsPrivada);
    const total = delGrupo.length;
    const completadas = delGrupo.filter((c) => c.Completada).length;
    const porcentaje = total > 0 ? Math.round((completadas / total) * 100) : 0;
    return { total, completadas, porcentaje };
  }, [checklists]);

  const checklistsOrdenados = useMemo(
    () => [...checklists].sort((a, b) => Number(Boolean(a.Completada)) - Number(Boolean(b.Completada))),
    [checklists]
  );

  function handleAddParticipant(user) {
    if (!lock.canEdit("participantes")) return;
    persistAddParticipant({ userId: user.id });
  }

  function handleAddExternalInvite() {
    if (!lock.canEdit("participantes") || !canInviteExternal) return;
    persistAddParticipant({ email: normalizedSearch });
  }

  async function persistAddParticipant(payload) {
    if (!trip?.id || !lock.canEdit("participantes")) return;
    try {
      setMutatingParticipants(true);
      setParticipantMessage("");
      const resultado = await addTripParticipant(trip.id, payload);
      setParticipantSearch("");
      setUserOptions([]);
      if (isAdmin) setGroupView("invitaciones");
      if (payload.email) {
        avisar("Invitación enviada", resultado?.message || "La invitación se envió correctamente.");
      }
      await loadTripDetail();
    } catch (error) {
      setParticipantMessage(error.message || "No se pudo agregar el participante.");
    } finally {
      setMutatingParticipants(false);
    }
  }

  async function handleTransferAdministration(participant) {
    if (!isAdmin || !trip?.id || !lock.canEdit("participantes") ||
        trip.status !== "activo" || mutatingParticipants || transferenciaPendienteRef.current ||
        participant.status !== "aceptado" || participant.kind === "external" ||
        String(participant.id) === String(currentUser?.id)) return;
    transferenciaPendienteRef.current = true;
    try {
      const confirmado = await new Promise((resolve) => {
        appAlert(
          `¿Transferir la organización a ${participant.nombreCompleto}?`,
          `${participant.nombreCompleto} podrá administrar el viaje. Vos seguirás en el grupo como participante y perderás los permisos de administrador.`,
          [
            { text: "Cancelar", style: "cancel", onPress: () => resolve(false) },
            { text: "Transferir organización", onPress: () => resolve(true) },
          ],
          { tipo: "warning", cancelable: true, onDismiss: () => resolve(false) },
        );
      });
      if (!confirmado) return;
      setTransfiriendoAdministracion(true);
      const resultado = await transferTripAdministration(trip.id, Number(participant.id));
      setTrip((prev) => ({
        ...prev,
        admin: { ...participant },
        participants: prev.participants.map((p) => ({
          ...p,
          role: String(p.id ?? p.IdUsuario) === String(participant.id)
            ? "administrador" : String(p.id ?? p.IdUsuario) === String(currentUser.id)
              ? "participante" : p.role,
        })),
      }));
      setGroupView("participantes");
      setShowInvitePanel(false);
      setSentInvitations([]);
      await loadTripDetail();
      appAlert("Administración transferida", resultado.message, undefined, { tipo: "success" });
    } catch (error) {
      if (esErrorDeLimite(error)) {
        mostrarLimiteAlcanzado(error, { titulo: "No se pudo transferir la administración" });
      } else {
        appAlert("No se pudo transferir la administración", error.message, undefined, { tipo: "error" });
      }
      await loadTripDetail();
    } finally {
      transferenciaPendienteRef.current = false;
      setTransfiriendoAdministracion(false);
    }
  }

  function handleRemoveParticipant(participant) {
    if (!lock.canEdit("participantes")) return;

    let mensaje = `¿Seguro que querés expulsar a ${participant.nombreCompleto} del viaje?`;

    if (participant.kind !== "external") {
      const resumenParticipante = settlement?.ResumenParticipantes?.find(
        (item) => item.IdUsuario === participant.id
      );
      const saldoPendiente = Number(resumenParticipante?.BalancePendiente ?? 0);
      if (saldoPendiente !== 0) {
        mensaje += ` Todavía tiene un saldo pendiente de liquidar de ${formatMoney(
          Math.abs(saldoPendiente),
          settlement?.Moneda ?? trip?.currency
        )}. Su historial de gastos se conservará igual.`;
      }
    }
    appAlert("Expulsar participante", mensaje, [
      { text: "Cancelar", style: "cancel" },
      { text: "Expulsar del viaje", style: "destructive", onPress: () => persistRemoveParticipant(participant) },
    ], { tipo: "warning", cancelable: true });
  }

  async function persistRemoveParticipant(participant) {
    if (!lock.canEdit("participantes") || !trip?.id) return;
    try {
      setMutatingParticipants(true);
      setParticipantMessage("");
      if (participant.kind === "external") {
        await removeTripExternalInvitation(trip.id, participant.email);
        appAlert("Listo", "Se quitó la invitación externa correctamente.", undefined, { tipo: "success" });
      } else {
        const resultado = await removeTripParticipant(trip.id, participant.id);
        appAlert(
          "Participante expulsado",
          resultado?.advertencia
            ? `${resultado.message}. ${resultado.advertencia}`
            : resultado?.message || "El participante fue expulsado del viaje correctamente.",
          undefined,
          { tipo: "success" }
        );
      }
      await loadTripDetail();
    } catch (error) {
      setParticipantMessage(error.message || "No se pudo quitar el participante.");
    } finally {
      setMutatingParticipants(false);
    }
  }


  async function handleCreateActivity(payload, options = {}) {
    if (!trip?.id || !lock.canEdit("itinerario") || !activityModalDay) return null;

    let resultado;
    if (payload.id) {
      const { idDiaDestino, confirmacionMovimiento, ...datos } = payload;
      const mueve = Boolean(idDiaDestino) && idDiaDestino !== activityModalDay.id;
      if (!confirmacionMovimiento) {
        resultado = await updateActivity(
          trip.id,
          activityModalDay.id,
          datos.id,
          datos,
          mueve ? { ignorarAdvertencia: true } : options
        );
        if (resultado?.advertencia || resultado?.confirmarTareasEntradas) return resultado;
      }
      if (mueve) {
        const movida = await moveActivity(trip.id, activityModalDay.id, datos.id, {
          idDiaDestino,
          ...(confirmacionMovimiento ?? {}),
        });
        if (movida?.requiereConfirmacion) return movida;
        resultado = movida;
      }
      finalizarEdicionActividad(payload.id);
    } else {
      resultado = await createActivity(trip.id, activityModalDay.id, payload, options);
      if (resultado?.advertencia) return resultado;
    }
    await loadTripDetail();
    return resultado;
  }

  async function moverActividadArrastrada(diaOrigen, actividad, diaDestino, confirmacion = null) {
    if (!trip?.id || !lock.canEdit("itinerario")) return;
    try {
      const resultado = await moveActivity(trip.id, diaOrigen.dayId, actividad.id, {
        idDiaDestino: diaDestino.dayId,
        ...(confirmacion ?? {}),
      });
      if (resultado?.requiereConfirmacion) {
        appAlert(
          "¿Mover la actividad?",
          resultado.mensaje,
          [
            { text: "Cancelar", style: "cancel" },
            {
              text: "Mover igual",
              onPress: () =>
                moverActividadArrastrada(
                  diaOrigen,
                  actividad,
                  diaDestino,
                  confirmacionDeMovimiento(resultado)
                ),
            },
          ],
          { tipo: "warning" }
        );
        return;
      }
      await loadTripDetail();
      appAlert(
        "Actividad movida",
        `"${actividad.title}" ahora está el ${diaDestino.dayDateText}.`,
        undefined,
        { tipo: "success" }
      );
    } catch (error) {
      avisar(
        "No se pudo mover la actividad",
        error.message || "Ocurrió un problema al mover la actividad."
      );
    }
  }

  async function guardarTraslado(payload) {
    const actividad = trasladoModal?.actividad;
    const resultado = actividad
      ? await updateTransfer(trip.id, actividad.id, payload)
      : await createTransfer(trip.id, payload);
    if (resultado?.guardado) await loadTripDetail();
    return resultado;
  }

  function cerrarTraslado() {
    if (trasladoModal?.actividad) finalizarEdicionActividad(trasladoModal.actividad.id);
    setTrasladoModal(null);
  }

  async function cambiarOcultoTraslado(tramo, oculto) {
    try {
      await hideTransfer(trip.id, refDeTramo(tramo), oculto);
      await loadTripDetail();
    } catch (error) {
      mostrarAlertaConfirmacion("Error", error.message || "No se pudo actualizar el traslado.");
    }
  }

  function eliminarTraslado() {
    const { actividad, dayId } = trasladoModal;
    handleDeleteActivity(
      dayId,
      actividad.id,
      actividad.title,
      actividad.tareasEntradasPendientes,
      cerrarTraslado
    );
  }

  function cambiarRecorrido() {
    cerrarTraslado();
    navigation.navigate("EditarViaje", { tripId: trip.id, initialTab: "destinations" });
  }

  function irAlDestino(acceso) {
    const dia = itinerarioConDestinos.dias.find(
      (item) => itinerarioConDestinos.encabezados[item.dayId]?.indice === acceso.indice
    );
    const encabezado = dia ? encabezadoRefs.current[dia.dayId] : null;
    if (scrollRef.current && encabezado) {
      centerInScroll(scrollRef.current, encabezado, { align: "top", margin: spacing.sm });
    }
  }

  function renderInicioDelDia(day) {
    const indice = day.infoDestino?.indices[0];
    return (
      <>
        {day.marcaLlegada ? (
          <MarcaLlegada
            texto={day.marcaLlegada}
            color={colorDeDestino(indice)}
            fondo={colorSuaveDeDestino(indice)}
          />
        ) : null}
        {renderTrasladosDelDia(day.dayId)}
      </>
    );
  }

  function renderTrasladosDelDia(dayId) {
    if (!lock.canEdit("itinerario")) return null;
    return tramosDelDia(trip?.traslados, dayId).map((tramo) => (
      <TrasladoCard
        key={`${tramo.tipo}-${tramo.idDestinoOrigen ?? ""}-${tramo.idDestinoLlegada ?? ""}`}
        tramo={tramo}
        onAgendar={(elegido) => setTrasladoModal({ tramo: elegido })}
        onOcultar={(elegido) => cambiarOcultoTraslado(elegido, true)}
        onMostrar={(elegido) => cambiarOcultoTraslado(elegido, false)}
      />
    ));
  }

  async function handleRebuildSettlement() {
    if (!trip?.id || !lock.canEdit("gastos")) return;
    try {
      setLoadingSettlement(true);
      setSettlementError("");
      const data = await rebuildTripSettlement(trip.id);
      setSettlement(data);
    } catch (error) {
      setSettlementError(error.message || "No se pudo recalcular la liquidación.");
    } finally {
      setLoadingSettlement(false);
    }
  }

  async function runTransferAction(transferId, action) {
    if (!trip?.id || !lock.canEdit("gastos")) return;
    try {
      setUpdatingTransferId(transferId);
      setSettlementError("");
      const data = await action();
      setSettlement(data);
    } catch (error) {
      setSettlementError(error.message || "No se pudo actualizar la transferencia.");
    } finally {
      setUpdatingTransferId(null);
    }
  }

  function handleMarkTransferPaid(transferId, realizada) {
    return runTransferAction(transferId, () =>
      markSettlementTransferPaid(trip.id, transferId, realizada)
    );
  }

  function handleReportTransfer(transferId) {
    return runTransferAction(transferId, () => reportSettlementTransfer(trip.id, transferId));
  }

  function handleRejectTransfer(transferId) {
    appAlert(
      "¿No te llegó la transferencia?",
      "Le vamos a avisar para que la revise. La deuda vuelve a quedar pendiente.",
      [
        { text: "Volver", style: "cancel" },
        {
          text: "No me llegó",
          style: "destructive",
          onPress: () =>
            runTransferAction(transferId, () => rejectSettlementTransfer(trip.id, transferId)),
        },
      ]
    );
  }

  const [activityFeedback, setActivityFeedback] = useState(null);
  const [generandoRutaDayId, setGenerandoRutaDayId] = useState(null);
  const [generandoDestino, setGenerandoDestino] = useState(null);
  const [mapaModalData, setMapaModalData] = useState(null);
  const [modoTransporteDayId, setModoTransporteDayId] = useState({});

  const dayCardRefs = useRef({});
  const encabezadoRefs = useRef({});

  function handleToggleDay(dayId, isExpanded) {
    if (isExpanded) {
      setExpandedDayId(null);
      return;
    }

    setExpandedDayId(dayId);
    setTimeout(() => {
      const scroller = scrollRef.current;
      const card = dayCardRefs.current[dayId];
      if (scroller && card) {
        centerInScroll(scroller, card, { align: "top", margin: spacing.sm });
      }
    }, 200);
  }

  function resolverModoDelDia(dayId, ruta) {
    return modoTransporteDayId[dayId] ?? ruta?.modo ?? "walking";
  }

  function cambiarModoDelDia(dayId, modo) {
    setModoTransporteDayId((current) => ({ ...current, [dayId]: modo }));
  }

  function resolverModoDestino(dayId, ruta, idDestino) {
    return modoTransporteDayId[`${dayId}-${idDestino}`] ?? ruta?.modo ?? "walking";
  }

  function cambiarModoDestino(dayId, idDestino, modo) {
    setModoTransporteDayId((current) => ({ ...current, [`${dayId}-${idDestino}`]: modo }));
  }

  function propsRutaDelDia(day) {
    return {
      dayId: day.dayId,
      actividades: day.actividades,
      ruta: day.ruta,
      rutas: day.rutas,
      infoDestino: day.infoDestino,
      separacion: day.separacion,
      canEdit: lock.canEdit("itinerario"),
      modoSeleccionado: resolverModoDelDia(day.dayId, day.ruta),
      generando: generandoRutaDayId === day.dayId,
      onCambiarModo: (modo) => cambiarModoDelDia(day.dayId, modo),
      onGenerar: (modo) => handleGenerarRuta(day.dayId, modo),
      onVerMapa: setMapaModalData,
      modoDeDestino: (idDestino, ruta) => resolverModoDestino(day.dayId, ruta, idDestino),
      generandoDestino,
      onCambiarModoDestino: (idDestino, modo) => cambiarModoDestino(day.dayId, idDestino, modo),
      onGenerarDestino: (idDestino, modo) => handleGenerarRuta(day.dayId, modo, idDestino),
      onVerMapaDestino: setMapaModalData,
    };
  }

  async function handleGenerarRuta(dayId, modo, idDestino = null) {
    if (!trip?.id || !lock.canEdit("itinerario") || generandoRutaDayId) return;

    setGenerandoRutaDayId(dayId);
    setGenerandoDestino(idDestino);
    try {
      const resultado = await generateTripRoute(trip.id, dayId, modo, idDestino);
      const recargaOk = await loadTripDetail();

      if (!recargaOk) {
        setActivityFeedback({
          success: false,
          message:
            "La ruta se generó, pero no pudimos actualizar la vista. Recargá la pantalla para verla.",
        });
        return;
      }

      const excluidas = resultado.actividadesExcluidas ?? [];
      setActivityFeedback({
        success: true,
        message: excluidas.length
          ? `${resultado.message} Quedaron afuera por no tener ubicación cargada: ${excluidas
              .map((a) => a.nombre)
              .join(", ")}.`
          : resultado.message,
      });
    } catch (error) {
      setActivityFeedback({
        success: false,
        message:
          (error && error.message) ||
          "No se pudo generar la ruta para este día.",
      });
    } finally {
      setGenerandoRutaDayId(null);
      setGenerandoDestino(null);
    }
  }

  async function abrirGoogleMaps(dayId, actividades, ruta) {
    const actividadesConUbicacion = actividades.filter(
      (item) => item.lat || item.latitude || item.lugarInteres?.lat || item.lugarInteres?.latitude
    );

    if (!actividadesConUbicacion || actividadesConUbicacion.length === 0) {
      avisar("Aviso", "No hay actividades con ubicación para mostrar en Google Maps.");
      return;
    }

    const getLat = (act) =>
      act.lat ?? act.latitude ?? act.lugarInteres?.lat ?? act.lugarInteres?.latitude;
    const getLng = (act) =>
      act.lng ?? act.longitude ?? act.lugarInteres?.lng ?? act.lugarInteres?.longitude;

    const origen = actividadesConUbicacion[0];
    const destino = actividadesConUbicacion[actividadesConUbicacion.length - 1];

    const waypoints = actividadesConUbicacion.slice(1, -1);
    const waypointsString = waypoints
      .map((act) => `${getLat(act)},${getLng(act)}`)
      .join("|");

    const originCoords = `${getLat(origen)},${getLng(origen)}`;
    const destinationCoords = `${getLat(destino)},${getLng(destino)}`;

    const modoSeleccionado = resolverModoDelDia(dayId, ruta);
    let travelmode = "walking";
    if (modoSeleccionado === "driving") travelmode = "driving";
    else if (modoSeleccionado === "bicycling") travelmode = "bicycling";

    let url = `https://www.google.com/maps/dir/?api=1&origin=${originCoords}&destination=${destinationCoords}&travelmode=${travelmode}`;

    if (waypointsString) {
      url += `&waypoints=${waypointsString}`;
    }

    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        avisar("Error", "No se pudo abrir Google Maps en este dispositivo.");
      }
    } catch (error) {
      avisar("Error", "Ocurrió un error al intentar abrir el mapa.");
    }
  }

  function handleDeleteActivity(
    dayId,
    activityId,
    activityTitle,
    tareasPendientes = [],
    alEliminar
  ) {
    if (!lock.canEdit("itinerario")) return;
    confirmarBorradoActividad(dayId, activityId, activityTitle, tareasPendientes, alEliminar);
  }

  function confirmarBorradoActividad(
    dayId,
    activityId,
    activityTitle,
    tareasPendientes = [],
    alEliminar
  ) {
    const conTareas = Array.isArray(tareasPendientes) && tareasPendientes.length > 0;
    const mensaje =
      `Se va a eliminar "${activityTitle}" del itinerario.` +
      avisoTareasAlEliminar(tareasPendientes) +
      " Esta acción no se puede deshacer.";
    const eliminar = () =>
      ejecutarBorradoActividad(
        dayId,
        activityId,
        activityTitle,
        { confirmarEliminarTareas: conTareas },
        alEliminar
      );

    appAlert(
      "¿Eliminar actividad?",
      mensaje,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Eliminar",
          style: "destructive",
          onPress: eliminar,
        }
      ]
    );
  }

  async function ejecutarBorradoActividad(dayId, activityId, title, opciones = {}, alEliminar) {
    try {
      await deleteActivity(trip.id, dayId, activityId, opciones);
      await loadTripDetail();
      alEliminar?.();
      mostrarAlertaConfirmacion("Éxito", `"${title}" se eliminó correctamente.`);
    } catch (error) {
      if (error?.detalle?.codigo === "confirmar_tareas_entradas") {
        confirmarBorradoActividad(dayId, activityId, title, error.detalle.tareas, alEliminar);
        return;
      }
      mostrarAlertaConfirmacion("Error", error.message || "Ocurrió un problema al intentar eliminar la actividad.");
    }
  }

  useEffect(() => {
    if (!activityFeedback) return;
    const timeout = setTimeout(() => setActivityFeedback(null), 5000);
    return () => clearTimeout(timeout);
  }, [activityFeedback]);

  async function handleConfirmDelete() {
    if (!trip?.id || trip?.hasLeft) return;
    try {
      setShowDeleteModal(false);
      setLoading(true);

      await deleteTrip(trip.id);

      setLoading(false);
      navigation.reset({
        index: 0,
        routes: [{ name: "Tabs" }],
      });

      setTimeout(() => {
        appAlert("Viaje dado de baja", "El viaje ha sido eliminado correctamente.");
      }, 300);
    } catch (error) {
      setLoading(false);
      setTimeout(() => {
        appAlert("Error", error.message || "Ocurrió un problema al intentar eliminar el viaje.");
      }, 300);
    }
  }

  if (!trip) {
    return (
      <ScreenContainer fullWidth padded={false}>
        <View style={styles.body}>
          <View style={styles.sectionCard}>
            <Text style={styles.sectionHeading}>No se pudo cargar el viaje</Text>
            <Text style={styles.sectionCopy}>
              {loadError || "No se encontró información para mostrar."}
            </Text>
          </View>
        </View>
      </ScreenContainer>
    );
  }

  const mostrarBannerDiasLibres = lock.canEdit("itinerario") && cantDiasLibres > 0;
  const etiquetaExplorar = lock.canEdit("itinerario") ? "Explorar lugares" : "Ver mapa del viaje";
  const puedeGuardarOffline =
    offlineDisponible() && !trip?.hasLeft && String(trip?.status ?? "").toLowerCase() === "activo";
  const puedeExportar = !sinConexion && String(trip?.status ?? "").toLowerCase() !== "cancelado";


  return (
    <ScreenContainer fullWidth padded={false}>
      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator color={colors.primary} size="large" />
        </View>
      ) : null}
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: 132 + keyboardInset }]}
        keyboardShouldPersistTaps="handled"
        ref={scrollRef}
        scrollEnabled={!arrastrandoActividad}
        showsVerticalScrollIndicator={false}
      >
        <ImageBackground
          imageStyle={styles.heroImage}
          source={{ uri: trip.image }}
          style={styles.hero}
        >
          <LinearGradient
            colors={
              lock.isFinished
                ? ["rgba(22,26,36,0.45)", "rgba(9,19,45,0.9)"]
                : ["rgba(4,16,36,0.15)", "rgba(9,19,45,0.82)"]
            }
            style={styles.heroGradient}
            pointerEvents="box-none"
          >
            <View style={styles.heroActions} pointerEvents="box-none">
              <IconCircleButton icon="arrow-left" onPress={() => navigation.goBack()} />
              <View style={styles.heroActionsRight} pointerEvents="box-none">
                {isAdmin && lock.canEdit("viaje") ? (
                  <IconCircleButton
                    accessibilityLabel="Editar viaje"
                    icon="pen-to-square"
                    onPress={() =>
                      navigation.navigate("EditarViaje", { tripId: trip.id })
                    }
                  />
                ) : null}

                <IconCircleButton
                  icon="ellipsis-vertical"
                  onPress={() => {
                    if (trip?.hasLeft) {
                      appAlert(
                        "Modo consulta",
                        "Estás consultando este viaje desde tu historial. No se puede gestionar."
                      );
                      return;
                    }
                    if (sinConexion) {
                      appAlert(
                        "Sin conexión",
                        "Necesitás conexión para gestionar el viaje."
                      );
                      return;
                    }
                    if (isAdmin) {
                      setShowOptionsMenu(true);
                    } else {
                      appAlert(
                        "Acceso denegado",
                        "Solo el administrador de este viaje puede gestionarlo."
                      );
                    }
                  }}
                />
              </View>
            </View>

            <View style={styles.heroContent}>
              {lock.isFinished ? (
                <View style={styles.finishedStamp}>
                  <FontAwesome6 color={colors.primary} name="flag-checkered" size={12} />
                  <Text style={styles.finishedStampText}>Viaje finalizado</Text>
                </View>
              ) : null}
              <Text style={styles.heroMeta}>{`${formatHeroDate(trip)} · ${
                participantItems.length
              } ${participantItems.length === 1 ? "persona" : "personas"}`}</Text>
              <Text style={styles.heroTitle}>{trip.title}</Text>
              <Text style={styles.heroSubtitle}>{trip.destination}</Text>
              <View style={styles.heroFooter}>
                <AvatarStack
                  max={4}
                  overflowLabel={
                    participantItems.length > 4 ? `+${participantItems.length - 4}` : ""
                  }
                  participants={participantItems}
                  size={34}
                />
              </View>
            </View>
          </LinearGradient>
        </ImageBackground>

        <View style={styles.tabBar}>
          {tabs.map((tab) => {
            const active = tab.id === activeTab;
            const locked = lock.isTabLocked(tab.id);
            const needsAttention =
              tab.id === "gastos" && lock.isFinished && lock.canEdit("gastos") && pendingTransfers.length > 0;
            return (
              <Pressable
                key={tab.id}
                accessibilityLabel={
                  locked
                    ? `${tab.label}, solo lectura`
                    : needsAttention
                      ? `${tab.label}, hay pagos pendientes`
                      : tab.label
                }
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => setActiveTab(tab.id)}
                style={[styles.tabButton, active && styles.tabButtonActive]}
              >
                <View>
                  <FontAwesome6
                    color={
                      active ? colors.accent : locked ? colors.textMuted : colors.primary
                    }
                    name={tab.icon}
                    size={18}
                  />
                  {locked ? (
                    <View style={[styles.tabBadge, styles.tabLockBadge]}>
                      <FontAwesome6 color={colors.textInverse} name="lock" size={7} />
                    </View>
                  ) : null}
                  {needsAttention ? (
                    <View
                      testID="tab-gastos-pendientes"
                      style={[styles.tabBadge, styles.tabAttentionBadge]}
                    />
                  ) : null}
                </View>
                <Text style={[styles.tabText, active && styles.tabTextActive]}>
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {sinConexion ? (
          <View style={styles.offlineStrip} testID="banner-sin-conexion">
            <FontAwesome6 name="wifi" size={12} color={colors.warning} />
            <Text style={styles.offlineStripText} numberOfLines={1} testID="banner-sin-conexion-texto">
              {sincronizadoEn
                ? `Sin conexión · datos del ${formatearSincronizacion(sincronizadoEn)}`
                : loadError || "Sin conexión · los cambios se habilitan al volver"}
            </Text>
          </View>
        ) : null}

        {lock.isFinished && !lock.hasLeft && activeTab === "resumen" ? (
          <View style={styles.finishedBanner}>
            <FontAwesome6 name="flag-checkered" size={16} color={colors.primary} />
            <View style={styles.readOnlyBannerContent}>
              <Text style={styles.readOnlyBannerTitle}>
                {lock.endDateLabel
                  ? `Este viaje terminó el ${lock.endDateLabel}`
                  : "Este viaje terminó"}
              </Text>
              <Text style={styles.readOnlyBannerText}>
                {pendingTransfers.length > 0
                  ? `Podés consultar todo. Quedan ${pendingTransfers.length} ${
                      pendingTransfers.length === 1 ? "pago pendiente" : "pagos pendientes"
                    } para cerrar las cuentas.`
                  : "Podés consultar todo y seguir cargando y saldando gastos."}
              </Text>
              {isAdmin && lock.canEdit("viaje") && lock.infoEditableUntilLabel ? (
                <Text style={styles.readOnlyBannerText}>
                  {`Como admin, podés editar los datos del viaje hasta el ${lock.infoEditableUntilLabel}.`}
                </Text>
              ) : null}
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setGastosView("transferencias");
                  setActiveTab("gastos");
                }}
                style={({ pressed }) => [styles.readOnlyBackButton, pressed && { opacity: 0.6 }]}
              >
                <Text style={styles.readOnlyBackButtonText}>Ir a Gastos</Text>
                <FontAwesome6 color={colors.primary} name="chevron-right" size={11} />
              </Pressable>
            </View>
          </View>
        ) : null}

        {trip?.hasLeft ? (
          <View style={styles.readOnlyBanner}>
            <FontAwesome6 name="triangle-exclamation" size={16} color={colors.warning} />
            <View style={styles.readOnlyBannerContent}>
              <Text style={styles.readOnlyBannerTitle}>
                Ya no formás parte de este viaje
              </Text>
              <Text style={styles.readOnlyBannerText}>
                Podés consultar la información del viaje, pero ya no podés realizar modificaciones.
              </Text>
            </View>
          </View>
        ) : null}

        <View style={styles.body}>
          {loadError && !sinConexion ? (
            <View style={styles.sectionCard}>
              <Text style={styles.sectionHeading}>No se pudo cargar el viaje</Text>
              <Text style={styles.sectionCopy}>{loadError}</Text>
            </View>
          ) : null}

          {activeTab === "resumen" ? (
            <View style={styles.summaryContainer}>
              <View style={styles.summaryGrid}>
                <Pressable
                  style={({ pressed }) => [
                    styles.summaryCard,
                    pressed && { opacity: 0.7, backgroundColor: colors.surfaceAlt }
                  ]}
                  onPress={() => setActiveTab("itinerario")}
                >
                  <View style={styles.summaryIconWrap}>
                    <FontAwesome6 name="moon" size={22} color={colors.primary} />
                  </View>
                  <Text style={styles.summaryValue}>{tripSummaryMetrics.noches}</Text>
                  <Text style={styles.summaryLabel}>Noches</Text>
                </Pressable>

                <Pressable
                  style={({ pressed }) => [
                    styles.summaryCard,
                    pressed && { opacity: 0.7, backgroundColor: colors.surfaceAlt }
                  ]}
                  onPress={() => setActiveTab("grupo")}
                >
                  <View style={styles.summaryIconWrap}>
                    <FontAwesome6 name="users" size={22} color={colors.primary} />
                  </View>
                  <Text style={styles.summaryValue}>{participantesActivos.length}</Text>
                  <Text style={styles.summaryLabel}>Viajeros</Text>
                </Pressable>

                <Pressable
                  style={({ pressed }) => [
                    styles.summaryCard,
                    pressed && { opacity: 0.7, backgroundColor: colors.surfaceAlt }
                  ]}
                  onPress={() => setActiveTab("gastos")}
                >
                  <View style={styles.summaryIconWrap}>
                    <FontAwesome6 name="sack-dollar" size={22} color={colors.primary} />
                  </View>
                  <TextoAjustable
                    style={styles.summaryValue}
                    textoCompacto={formatMoneyCompacto(
                      tripSummaryMetrics.totalGastadoMonto,
                      settlement?.Moneda || trip?.currency
                    )}
                    testID="resumen-gastos-grupo-valor"
                  >
                    {formatMoney(
                      tripSummaryMetrics.totalGastadoMonto,
                      settlement?.Moneda || trip?.currency
                    )}
                  </TextoAjustable>
                  <Text style={styles.summaryLabel}>
                    Gastos del grupo ({settlement?.Moneda || trip?.currency || "ARS"})
                  </Text>
                </Pressable>

                <Pressable
                  style={({ pressed }) => [
                    styles.summaryCard,
                    pressed && { opacity: 0.7, backgroundColor: colors.surfaceAlt }
                  ]}
                  onPress={() => setActiveTab("itinerario")}
                >
                  <View style={styles.summaryIconWrap}>
                    <FontAwesome6 name="clock" size={22} color={colors.primary} />
                  </View>
                  <Text style={styles.summaryValue}>
                    {tripSummaryMetrics.estaFinalizado
                      ? "Finalizado"
                      : tripSummaryMetrics.yaComenzo
                        ? "En curso"
                        : `${tripSummaryMetrics.diasFaltan} días`}
                  </Text>
                  <Text style={styles.summaryLabel}>
                    {tripSummaryMetrics.estaFinalizado ? "Estado" : tripSummaryMetrics.yaComenzo ? "Estado" : "Faltan"}
                  </Text>
                </Pressable>
              </View>

              <View style={styles.progressCard}>
                <View style={styles.progressHeader}>
                  <Text style={styles.progressTitle}>Organización del viaje</Text>
                  <Text style={styles.progressPercent}>{tripSummaryMetrics.avance}%</Text>
                </View>

                <View style={styles.progressBarTrack}>
                  <View
                    style={[
                      styles.progressBarFill,
                      { width: `${tripSummaryMetrics.avance}%` },
                    ]}
                  />
                </View>

                <Text style={styles.progressHint}>
                  Completa checklist, gastos y documentos para llegar al 100%
                </Text>
              </View>

              <View style={styles.quickAccessStack}>
                <Pressable
                  style={({ pressed }) => [
                    styles.quickAccessRow,
                    pressed && styles.quickAccessRowPressed,
                  ]}
                  onPress={() => setActiveTab("gastos")}
                >
                  <View style={styles.quickAccessLeft}>
                    <View style={styles.quickAccessIconWrap}>
                      <FontAwesome6 name="sack-dollar" size={18} color={colors.primary} />
                    </View>
                    <View>
                      <Text style={styles.quickAccessTitle}>Ver gastos</Text>
                      <Text style={styles.quickAccessSub}>
                        {tripSummaryMetrics.cantGastos}{" "}
                        {tripSummaryMetrics.cantGastos === 1
                          ? "registrado"
                          : "registrados"}
                      </Text>
                    </View>
                  </View>
                  <FontAwesome6 name="chevron-right" size={14} color={colors.primary} />
                </Pressable>

                <Pressable
                  style={({ pressed }) => [
                    styles.quickAccessRow,
                    pressed && styles.quickAccessRowPressed,
                  ]}
                  onPress={() => setActiveTab("docs")}
                >
                  <View style={styles.quickAccessLeft}>
                    <View style={styles.quickAccessIconWrap}>
                      <FontAwesome6 name="file-lines" size={18} color={colors.primary} />
                    </View>
                    <View>
                      <Text style={styles.quickAccessTitle}>Documentos</Text>
                      <Text style={styles.quickAccessSub}>
                        {tripSummaryMetrics.cantDocs}{" "}
                        {tripSummaryMetrics.cantDocs === 1 ? "subido" : "subidos"}
                      </Text>
                    </View>
                  </View>
                  <FontAwesome6 name="chevron-right" size={14} color={colors.primary} />
                </Pressable>

                <Pressable
                  style={({ pressed }) => [
                    styles.quickAccessRow,
                    pressed && styles.quickAccessRowPressed,
                  ]}
                  onPress={() => setActiveTab("checklist")}
                >
                  <View style={styles.quickAccessLeft}>
                    <View style={styles.quickAccessIconWrap}>
                      <FontAwesome6 name="clipboard-check" size={18} color={colors.primary} />
                    </View>
                    <View>
                      <Text style={styles.quickAccessTitle}>Checklist</Text>
                      <Text style={styles.quickAccessSub}>Ver tareas pendientes</Text>
                    </View>
                  </View>
                  <FontAwesome6 name="chevron-right" size={14} color={colors.primary} />
                </Pressable>

                <Pressable
                  style={({ pressed }) => [
                    styles.quickAccessRow,
                    pressed && styles.quickAccessRowPressed,
                  ]}
                  onPress={() => setActiveTab("votar")}
                >
                  <View style={styles.quickAccessLeft}>
                    <View style={styles.quickAccessIconWrap}>
                      <FontAwesome6 name="check-to-slot" size={18} color={colors.primary} />
                    </View>
                    <View>
                      <Text style={styles.quickAccessTitle}>Decisiones</Text>
                      <Text style={styles.quickAccessSub}>
                        {tripSummaryMetrics.votacionesPendientes > 0
                          ? `${tripSummaryMetrics.votacionesPendientes} pendiente${
                              tripSummaryMetrics.votacionesPendientes > 1 ? "s" : ""
                            }`
                          : "Al día"}
                      </Text>
                    </View>
                  </View>
                  <FontAwesome6 name="chevron-right" size={14} color={colors.primary} />
                </Pressable>
              </View>
            </View>
          ) : null}

          {activeTab === "itinerario" ? (
            <>
              {mostrarBannerDiasLibres ? (
                <View style={styles.itineraryTopRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Tenés ${cantDiasLibres} ${
                      cantDiasLibres === 1 ? "día" : "días"
                    } sin planes. Completar con IA`}
                    onPress={() => setShowDiasLibresModal(true)}
                    style={({ pressed }) => [
                      styles.freeDaysBanner,
                      styles.freeDaysBannerEnFila,
                      pressed && styles.freeDaysBannerPressed,
                    ]}
                    testID="completar-dias-libres"
                  >
                    <View style={styles.freeDaysIcon}>
                      <FontAwesome6 name="wand-magic-sparkles" size={14} color={colors.primary} />
                    </View>
                    <View style={styles.freeDaysContent}>
                      <Text style={styles.freeDaysTitle}>
                        {cantDiasLibres === 1
                          ? "Tenés 1 día sin planes"
                          : `Tenés ${cantDiasLibres} días sin planes`}
                      </Text>
                      <Text style={styles.freeDaysSubtitle}>
                        {cantDiasLibres === 1 ? "Completalo con IA" : "Completalos con IA"}
                      </Text>
                    </View>
                    <FontAwesome6 name="chevron-right" size={13} color={colors.primary} />
                  </Pressable>

                  <Pressable
                    accessibilityLabel={etiquetaExplorar}
                    accessibilityRole="button"
                    onPress={() => navigation.navigate("ExplorePlaces", { tripId: trip.id })}
                    style={({ pressed }) => [styles.exploreTile, pressed && styles.exploreIconPressed]}
                    testID="explorar-lugares"
                  >
                    <FontAwesome6 name="map-location-dot" size={18} color={colors.primary} />
                    <Text style={styles.exploreTileText}>Explorar</Text>
                  </Pressable>
                </View>
              ) : null}

              <View
                style={[
                  styles.itinerarioHeader,
                  (mostrarBannerDiasLibres || sinConexion) && styles.itinerarioHeaderSoloToggle,
                ]}
              >
                {!mostrarBannerDiasLibres && !sinConexion ? (
                  <Pressable
                    accessibilityLabel={etiquetaExplorar}
                    accessibilityRole="button"
                    hitSlop={6}
                    onPress={() => navigation.navigate("ExplorePlaces", { tripId: trip.id })}
                    style={({ pressed }) => [styles.exploreIconRound, pressed && styles.exploreIconPressed]}
                    testID="explorar-lugares"
                  >
                    <FontAwesome6 name="map-location-dot" size={14} color={colors.primary} />
                  </Pressable>
                ) : null}
                <ItinerarioViewToggle onChange={setItinerarioView} value={itinerarioView} />
              </View>
            </>
          ) : null}

          {activeTab === "itinerario" && itinerarioView === "timeline" && accesosDestino ? (
            <AccesosDestino accesos={accesosDestino} onPress={irAlDestino} />
          ) : null}

          {activeTab === "itinerario" && itinerarioView === "timeline" ? (
            itinerarioConDestinos.dias.length > 0 ? (
              itinerarioConDestinos.dias.map((day) => {
                const {
                  dayId,
                  dayIndex,
                  dayDateText,
                  fechaRaw,
                  actividades,
                  ruta,
                  rutas,
                  infoDestino,
                  separacion,
                } = day;
                const encabezado = itinerarioConDestinos.encabezados[dayId];
                const chipDia = chipDelDia(infoDestino);
                const isExpanded = expandedDayId === dayId;
                const esHoy = isTodayISO(fechaRaw);
                const puedeSugerirEnDia =
                  lock.canEdit("itinerario") && Number.isInteger(dayId);

                return (
                  <Fragment key={dayId}>
                  {encabezado ? (
                    <View
                      collapsable={false}
                      ref={(node) => {
                        encabezadoRefs.current[dayId] = node;
                      }}
                    >
                      <EncabezadoDestino encabezado={encabezado} />
                    </View>
                  ) : null}
                  <View
                    collapsable={false}
                    ref={(node) => {
                      dayCardRefs.current[dayId] = node;
                    }}
                    style={[
                      styles.dayCard,
                      !isExpanded && styles.dayCardCompact,
                      infoDestino?.tipo === TIPOS_DIA.EN_VIAJE && styles.dayCardEnViaje,
                    ]}
                    testID={`itinerario-dia-${dayId}`}
                  >
                    <Pressable
                      onPress={() => handleToggleDay(dayId, isExpanded)}
                      style={styles.dayHeader}
                    >
                      <View
                        style={[
                          styles.dayIndex,
                          isExpanded && styles.dayIndexActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.dayIndexText,
                            isExpanded && styles.dayIndexTextActive,
                          ]}
                        >
                          {dayIndex}
                        </Text>
                      </View>
                      <View style={styles.dayTitleWrap}>
                        <View style={styles.dayTitleRow}>
                          <Text style={styles.dayTitle}>{dayDateText}</Text>
                          {esHoy ? (
                            <View style={styles.dayTodayPill}>
                              <Text style={styles.dayTodayText}>HOY</Text>
                            </View>
                          ) : null}
                        </View>
                        <Text style={styles.daySubtitle}>
                          Día {dayIndex} · {resumenDelDia(actividades)}
                        </Text>
                        {chipDia ? (
                          <View style={styles.dayChip}>
                            <ChipDia chip={chipDia} />
                          </View>
                        ) : null}
                      </View>
                      <FontAwesome6
                        color={colors.textSecondary}
                        name={isExpanded ? "chevron-up" : "chevron-down"}
                        size={14}
                      />
                    </Pressable>

                    {isExpanded ? (
                      <View style={styles.dayAgenda}>
                        {renderInicioDelDia(day)}
                        <DayAgenda
                          actividades={actividades}
                          fecha={fechaRaw}
                          separacion={separacion}
                          viaje={day.viaje}
                          renderPieZona={(clave) => (
                            <DayRouteSection {...propsRutaDelDia(day)} destino={clave} />
                          )}
                          canEdit={lock.canEdit("itinerario")}
                          onAdd={() =>
                            setActivityModalDay({
                              id: dayId,
                              label: `${dayDateText} · Día ${dayIndex}`,
                            })
                          }
                          onEdit={(item) => {
                            const enviado = enviarMensajeWebSocket({
                              tipo: "iniciar_edicion",
                              idActividad: item.id,
                            });

                            if (!enviado) return;

                            pendingEditRef.current = {
                              id: dayId,
                              label: `${dayDateText} · Día ${dayIndex}`,
                              activity: item,
                            };
                          }}
                          onDelete={(item) =>
                            handleDeleteActivity(
                              dayId,
                              item.id,
                              item.title ?? item.Titulo,
                              item.tareasEntradasPendientes
                            )
                          }
                          onAbrirDocumento={(documento) => abrirDocumento(documento.urlArchivo)}
                          onSuggestGap={
                            puedeSugerirEnDia
                              ? (desde, hasta) =>
                                  abrirSugerencias(dayId, { inicio: desde, fin: hasta })
                              : undefined
                          }
                        />

                        <DaySuggestionsSection
                          tripId={trip?.id}
                          tripTitle={trip?.title}
                          dia={day}
                          sugerencias={sugerenciasPorDia[dayId] ?? []}
                          canPropose={lock.canEdit("votaciones")}
                          onVotacionCreada={handleVotacionDesdeSugerencias}
                          onIrAVotar={() => setActiveTab("votar")}
                        />

                        {separacion ? null : <DayRouteSection {...propsRutaDelDia(day)} />}
                      </View>
                    ) : null}
                  </View>
                  </Fragment>
                );
              })
            ) : (
              <View style={styles.sectionCard}>
                <Text style={styles.sectionHeading}>Fechas sin definir</Text>
                <Text style={styles.sectionCopy}>
                  Establecé las fechas de ida y vuelta para estructurar el cronograma.
                </Text>
              </View>
            )
          ) : null}

          {activeTab === "itinerario" && itinerarioView === "calendario" ? (
            <ItinerarioCalendarView
              dias={itinerarioConDestinos.dias}
              tripId={trip?.id}
              tripTitle={trip?.title}
              canPropose={lock.canEdit("votaciones")}
              accesos={accesosDestino}
              generandoRutaDayId={generandoRutaDayId}
              generandoDestino={generandoDestino}
              resolverModo={resolverModoDelDia}
              onCambiarModo={cambiarModoDelDia}
              onVerMapa={setMapaModalData}
              resolverModoDestino={resolverModoDestino}
              onCambiarModoDestino={cambiarModoDestino}
              onVerMapaDestino={setMapaModalData}
              onGenerarRuta={lock.canEdit("itinerario") ? handleGenerarRuta : undefined}
              onSuggestGap={
                lock.canEdit("itinerario")
                  ? (day, desde, hasta) =>
                      abrirSugerencias(day.dayId, { inicio: desde, fin: hasta })
                  : undefined
              }
              sugerenciasPorDia={sugerenciasPorDia}
              renderEncabezadoDia={(day) => renderTrasladosDelDia(day.dayId)}
              onMoveActivity={
                lock.canEdit("itinerario")
                  ? (diaOrigen, actividad, diaDestino) =>
                      moverActividadArrastrada(diaOrigen, actividad, diaDestino)
                  : undefined
              }
              onArrastreChange={setArrastrandoActividad}
              onAddActivity={
                lock.canEdit("itinerario")
                  ? (day) =>
                      setActivityModalDay({
                        id: day.dayId,
                        label: `${day.dayDateText} · Día ${day.dayIndex}`,
                      })
                  : undefined
              }
              onDeleteActivity={
                lock.canEdit("itinerario")
                  ? (day, actividad) =>
                      handleDeleteActivity(
                        day.dayId,
                        actividad.id,
                        actividad.title,
                        actividad.tareasEntradasPendientes
                      )
                  : undefined
              }
              onEditActivity={
                lock.canEdit("itinerario")
                  ? (day, actividad) => {
                      const enviado = enviarMensajeWebSocket({
                        tipo: "iniciar_edicion",
                        idActividad: actividad.id,
                      });

                      if (!enviado) return;

                      pendingEditRef.current = {
                        id: day.dayId,
                        label: `${day.dayDateText} · Día ${day.dayIndex}`,
                        activity: actividad,
                      };
                    }
                  : undefined
              }
            />
          ) : null}

          {activeTab === "itinerario" && puedeExportar && itinerarioDias.length > 0 ? (
            <Pressable
              accessibilityLabel="Exportar itinerario en PDF o calendario"
              accessibilityRole="button"
              onPress={() => setShowExportar(true)}
              style={({ pressed }) => [styles.exportarBoton, pressed && styles.exportarBotonPressed]}
              testID="exportar-itinerario"
            >
              <View style={styles.exportarBotonIzquierda}>
                <FontAwesome6 name="download" size={17} color={colors.primary} />
                <View>
                  <Text style={styles.exportarBotonTexto}>Exportar itinerario</Text>
                  <Text style={styles.exportarBotonDetalle}>PDF o calendario</Text>
                </View>
              </View>
              <FontAwesome6 name="chevron-right" size={14} color={colors.primary} />
            </Pressable>
          ) : null}

          {activeTab === "gastos" ? (
            <View style={styles.sectionStack}>
              <View style={styles.sectionCard}>
                <ExpenseSummaryCard
                  canAddExpense={lock.canEdit("gastos")}
                  canRebuild={lock.canEdit("gastos")}
                  currency={settlement?.Moneda ?? trip.currency}
                  error={settlementError}
                  loading={loadingSettlement}
                  myExpense={settlement?.GastoUsuario ?? null}
                  myPersonalExpense={settlement?.GastoPersonalUsuario ?? 0}
                  mySaldo={mySettlementBalance}
                  onAddExpense={() => setShowAddGastoModal(true)}
                  onRebuild={handleRebuildSettlement}
                  onShowMyTransfers={() => handleGastosViewChange("transferencias")}
                  pendingTotal={totalPendienteLiquidacion}
                  rebuilding={loadingSettlement}
                  totalSpent={settlement?.TotalGastosViaje ?? 0}
                />
              </View>

              <View
                collapsable={false}
                onLayout={handleGastosCardLayout}
                ref={gastosCardRef}
                style={[styles.sectionCard, styles.groupCard]}
              >
                <SegmentedControl
                  onChange={handleGastosViewChange}
                  options={[
                    { id: "gastos", label: "Gastos" },
                    { id: "saldos", label: "Saldos" },
                    {
                      id: "transferencias",
                      label: "Transferencias",
                      badge: myTransfersToAct,
                    },
                  ]}
                  testID="gastos-view"
                  value={gastosView}
                />

                {gastosView === "gastos" ? (
                  <ExpenseList
                    categories={expenseCategories}
                    currency={settlement?.Moneda ?? trip.currency}
                    currentUserId={currentUser?.id}
                    error={expensesError}
                    expenses={expenses}
                    loading={expensesLoading}
                    canDelete={lock.canEdit("gastos")}
                    deletingExpenseId={deletingExpenseId}
                    onDeleteExpense={eliminarGasto}
                    canEdit={lock.canEdit("gastos") && !lock.isFinished}
                    onOpenExpense={abrirDetalleGasto}
                    onEditExpense={editarGasto}
                    onRetry={loadExpenses}
                    scrollRef={scrollRef}
                    cardRef={gastosCardRef}
                    onViewReceipt={(gasto) => setComprobanteViendo(gasto)}
                    onDownloadReceipt={handleDescargarComprobante}
                    downloadingReceiptId={descargandoComprobanteId}
                  />
                ) : gastosView === "transferencias" ? (
                  <SettlementTransfers
                    balances={settlement?.ResumenParticipantes ?? []}
                    canUpdate={lock.canEdit("gastos")}
                    currency={settlement?.Moneda ?? trip.currency}
                    currentUserId={currentUser?.id}
                    loading={loadingSettlement}
                    onConfirm={handleMarkTransferPaid}
                    onReject={handleRejectTransfer}
                    onReport={handleReportTransfer}
                    transfers={settlement?.Transferencias ?? []}
                    updatingTransferId={updatingTransferId}
                  />
                ) : (
                  <SettlementBalances
                    balances={settlement?.ResumenParticipantes ?? []}
                    currency={settlement?.Moneda ?? trip.currency}
                    currentUserId={currentUser?.id}
                    loading={loadingSettlement}
                    onShowBreakdown={abrirMiSaldo}
                  />
                )}
              </View>
            </View>
          ) : null}

          {activeTab === "docs" ? (
            <>
              <View
                collapsable={false}
                ref={documentosCardRef}
                style={styles.sectionCard}
                testID="docs-documentos-card"
              >
                <Text style={styles.sectionHeading}>Documentos</Text>
                {loadingDocumentos ? (
                  <ActivityIndicator
                    color={colors.primary}
                    style={{ marginTop: spacing.md }}
                  />
                ) : documentosError ? (
                  <Text style={styles.settlementError}>{documentosError}</Text>
                ) : (
                  <View style={{ marginTop: spacing.sm }}>
                    <DocumentosPorCategoria
                      documentos={documentos}
                      categorias={categoriasDocumentos}
                      categoriaFiltro={categoriaDocFiltro}
                      onCategoriaChange={setCategoriaDocFiltro}
                      onAbrir={abrirDocumentoDelRepositorio}
                      onDescargar={handleDescargarDocumento}
                      onEditar={
                        lock.canEdit("documentos")
                          ? (documento) => setDocumentoAEditar(documento)
                          : undefined
                      }
                      onEliminar={lock.canEdit("documentos") ? eliminarDocumento : undefined}
                      descargandoDocId={descargandoDocId}
                      eliminandoDocId={eliminandoDocId}
                      scrollRef={scrollRef}
                      cardRef={documentosCardRef}
                      idsOffline={idsOffline}
                      onAlternarOffline={puedeGuardarOffline ? handleAlternarOffline : undefined}
                      guardandoOfflineId={guardandoOfflineId}
                      sinConexion={sinConexion}
                    />
                  </View>
                )}

                {lock.canEdit("documentos") ? (
                  <PrimaryButton
                    label="Subir documentos"
                    icon="folder-open"
                    iconPosition="left"
                    onPress={() => setShowAddDocumentModal(true)}
                    style={[styles.fullButton, { marginTop: spacing.md }]}
                  />
                ) : null}
              </View>

              <View
                collapsable={false}
                ref={informacionCardRef}
                style={[styles.sectionCard, { marginTop: spacing.md }]}
                testID="docs-informacion-card"
              >
                <Text style={styles.sectionHeading}>Información relevante</Text>

                {loadingRepositorio ? (
                  <ActivityIndicator
                    color={colors.primary}
                    style={{ marginTop: spacing.md }}
                  />
                ) : repositorioError ? (
                  <Text style={styles.settlementError}>{repositorioError}</Text>
                ) : (
                  <View style={{ marginTop: spacing.sm }}>
                    <InformacionRelevantePorTipo
                      items={repositorioItems}
                      onCopiar={copiarContenido}
                      onEditar={
                        lock.canEdit("documentos")
                          ? (item) => {
                              setInfoItemToEdit(item);
                              setShowInfoModal(true);
                            }
                          : undefined
                      }
                      onEliminar={
                        lock.canEdit("documentos")
                          ? eliminarItemRepositorio
                          : undefined
                      }
                      eliminandoItemId={eliminandoItemId}
                      scrollRef={scrollRef}
                      cardRef={informacionCardRef}
                    />
                  </View>
                )}

                {lock.canEdit("documentos") ? (
                  <PrimaryButton
                    label="Agregar información"
                    icon="plus"
                    iconPosition="left"
                    onPress={() => {
                      setInfoItemToEdit(null);
                      setShowInfoModal(true);
                    }}
                    style={[styles.fullButton, { marginTop: spacing.md }]}
                  />
                ) : null}
              </View>
            </>
          ) : null}

          {activeTab === "checklist" ? (
            <View style={styles.sectionStack}>
              <View style={styles.checklistProgressCard}>
                <View style={styles.checklistProgressHeader}>
                  <Text style={styles.checklistProgressTitle}>Progreso general</Text>
                  <Text style={styles.checklistProgressPercent}>
                    {checklistStats.porcentaje}%
                  </Text>
                </View>
                <View style={styles.checklistProgressBarTrack}>
                  <View
                    style={[
                      styles.checklistProgressBarFill,
                      { width: `${checklistStats.porcentaje}%` },
                    ]}
                  />
                </View>
                <Text style={styles.checklistProgressSub}>
                  {checklistStats.completadas} de {checklistStats.total} tareas completadas
                </Text>
              </View>

              <View style={styles.checklistHeaderRow}>
                <Text style={styles.checklistSectionTitle}>
                  TAREAS ({checklists.length})
                </Text>

                {lock.canEdit("checklist") ? (
                  <Pressable
                    style={styles.checklistAddButton}
                    onPress={() => {
                      setChecklistAEditar(null);
                      setShowCrearChecklistModal(true);
                    }}
                  >
                    <Text style={styles.checklistAddButtonText}>+ Agregar</Text>
                  </Pressable>
                ) : null}
              </View>

              {loadingChecklists ? (
                <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.md }} />
              ) : checklistsError ? (
                <View style={styles.sectionCard}>
                  <Text style={styles.sectionCopy}>{checklistsError}</Text>
                </View>
              ) : (
                <View collapsable={false} ref={checklistsCardRef} testID="checklists-lista">
                <ChecklistsByCategory
                  checklists={checklistsOrdenados}
                  scrollRef={scrollRef}
                  cardRef={checklistsCardRef}
                  categorias={categoriasChecklist}
                  categoriaFiltro={categoriaChecklistFiltro}
                  onCategoriaChange={setCategoriaChecklistFiltro}
                  onEditar={(checklist) => {
                    setChecklistAEditar(checklist);
                    setShowCrearChecklistModal(true);
                  }}
                  onEliminar={eliminarChecklist}
                  onToggle={handleToggleChecklist}
                  puedeCompletar={lock.canEdit("checklist")}
                  eliminandoChecklistId={eliminandoChecklistId}
                  tripHasLeft={!lock.canEdit("checklist")}
                  currentUserId={currentUser?.id}
                  onAbrirDocumento={(documento) => abrirDocumento(documento.UrlArchivo)}
                  onAgregarDocumento={
                    lock.canEdit("documentos") ? (tarea) => abrirSubidaDesdeTarea(tarea) : undefined
                  }
                />
                </View>
              )}
            </View>
          ) : null}

          {activeTab === "votar" ? (
            <View style={styles.sectionStack}>
              {lock.canEdit("votaciones") ? (
                <Pressable
                  style={({ pressed }) => ({
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                    backgroundColor: colors.primary,
                    height: 48,
                    borderRadius: 12,
                    marginBottom: 16,
                    opacity: pressed ? 0.85 : 1,
                  })}
                  onPress={() => setShowCrearVotacionModal(true)}
                >
                  <FontAwesome6 name="plus" size={14} color="#fff" />
                  <Text style={{ color: "#fff", fontWeight: "800" }}>Crear votación</Text>
                </Pressable>
              ) : null}

              {loadingVotaciones ? (
                <ActivityIndicator color={colors.primary} />
              ) : votacionesError ? (
                <View style={styles.sectionCard}>
                  <Text style={styles.sectionCopy}>{votacionesError}</Text>
                </View>
              ) : votacionesVisibles.length === 0 ? (
                <View style={styles.sectionCard}>
                  <Text style={styles.sectionCopy}>
                    Todavía no hay votaciones para este viaje. ¡Creá la primera!
                  </Text>
                </View>
              ) : null}

              {votacionesVisibles.map((votacion) => {
                const esCancelada = votacion.Estado === "cancelada";
                const esCerrada = votacion.Estado
                  ? votacion.Estado === "cerrada"
                  : new Date(votacion.FechaCierre) < new Date();
                const finalizada = esCerrada || esCancelada;
                const mostrarResultados = finalizada || votacion.YaVoto;
                const puedeCambiarVoto =
                  votacion.YaVoto && !finalizada && lock.canEdit("votaciones");
                const opcionesElegidas = votosSeleccionados[votacion.IdVotacion] || [];
                const enviandoEsteVoto = votandoId === votacion.IdVotacion;
                const cancelandoEstaVotacion = cancelandoId === votacion.IdVotacion;
                const esCreador =
                  currentUser && String(currentUser.id) === String(votacion.IdCreador);
                const puedeCancelar = esCreador && !finalizada && lock.canEdit("votaciones");
                const puedeDesempatar = Boolean(esCreador) && lock.canEdit("votaciones");
                const estadoVotacion =
                  votacion.Estado || (finalizada ? "cerrada" : "abierta");
                const estadoLabel =
                  ESTADO_VOTACION_LABEL[estadoVotacion] || estadoVotacion;
                const fechaCierreTexto = formatFechaHoraCierre(votacion.FechaCierre);

                const togglePropuesta = (idPropuesta, tipo) => {
                  if (!lock.canEdit("votaciones")) return;
                  setVotosSeleccionados((prev) => {
                    const actuales = prev[votacion.IdVotacion] || [];
                    if (tipo === "opcion_unica") {
                      return { ...prev, [votacion.IdVotacion]: [idPropuesta] };
                    } else {
                      return actuales.includes(idPropuesta)
                        ? {
                            ...prev,
                            [votacion.IdVotacion]: actuales.filter(
                              (id) => id !== idPropuesta
                            ),
                          }
                        : {
                            ...prev,
                            [votacion.IdVotacion]: [...actuales, idPropuesta],
                          };
                    }
                  });
                };

                const registrarVoto = async () => {
                  if (!lock.canEdit("votaciones")) return;
                  if (opcionesElegidas.length === 0) {
                    avisar("Atención", "Por favor, seleccioná al menos una opción.");
                    return;
                  }

                  try {
                    setVotandoId(votacion.IdVotacion);
                    const resultado = await emitirVoto(
                      votacion.IdVotacion,
                      opcionesElegidas
                    );
                    avisar(
                      "¡Listo!",
                      resultado?.detail ||
                        "Voto registrado correctamente. ¡Gracias por participar!"
                    );
                    setVotacionesActivas((prev) =>
                      prev.map((v) =>
                        v.IdVotacion === votacion.IdVotacion
                          ? { ...v, YaVoto: true }
                          : v
                      )
                    );
                  } catch (error) {
                    avisar(
                      "No se pudo votar",
                      error.message || "Ocurrió un error al registrar tu voto."
                    );
                  } finally {
                    setVotandoId(null);
                  }
                };

                const cambiarVoto = async (idPropuesta) => {
                  if (!puedeCambiarVoto || cambiandoVotoId) return;
                  const actuales =
                    resultadosPorVotacion[votacion.IdVotacion]?.MisPropuestas ?? [];

                  let nuevas;
                  if (votacion.Tipo === "opcion_unica") {
                    if (actuales.includes(idPropuesta)) return;
                    nuevas = [idPropuesta];
                  } else if (actuales.includes(idPropuesta)) {
                    if (actuales.length === 1) {
                      avisar("Atención", "Tenés que dejar al menos una opción elegida.");
                      return;
                    }
                    nuevas = actuales.filter((id) => id !== idPropuesta);
                  } else {
                    nuevas = [...actuales, idPropuesta];
                  }

                  try {
                    setCambiandoVotoId(votacion.IdVotacion);
                    await modificarVoto(votacion.IdVotacion, nuevas);
                  } catch (error) {
                    if (error?.status === 409) {
                      setResultadosPorVotacion((prev) => {
                        const { [votacion.IdVotacion]: _descartado, ...resto } = prev;
                        return resto;
                      });
                      avisar(
                        "La votación cerró",
                        error.message ||
                          "La votación cerró antes de que se guardara el cambio. Se conservó tu voto anterior."
                      );
                      loadVotaciones();
                    } else {
                      avisar(
                        "No se pudo cambiar el voto",
                        error.message || "Ocurrió un error al cambiar tu voto."
                      );
                    }
                    setCambiandoVotoId(null);
                    return;
                  }

                  try {
                    const progreso = await getProgresoVotacion(votacion.IdVotacion);
                    setResultadosPorVotacion((prev) => ({
                      ...prev,
                      [votacion.IdVotacion]: progreso,
                    }));
                  } catch {
                  } finally {
                    setCambiandoVotoId(null);
                  }
                };

                const ejecutarCancelacion = async () => {
                  try {
                    setCancelandoId(votacion.IdVotacion);
                    const actualizada = await cancelarVotacion(votacion.IdVotacion);
                    avisar(
                      "Votación cancelada",
                      "La votación se canceló correctamente."
                    );
                    setVotacionesActivas((prev) =>
                      prev.map((v) =>
                        v.IdVotacion === votacion.IdVotacion
                          ? { ...v, ...actualizada }
                          : v
                      )
                    );
                    cargarSugerencias();
                  } catch (error) {
                    avisar(
                      "No se pudo cancelar",
                      error.message || "Ocurrió un error al cancelar la votación."
                    );
                  } finally {
                    setCancelandoId(null);
                  }
                };

                const cancelarEstaVotacion = () => {
                  confirmar(
                    "Cancelar votación",
                    `¿Seguro que querés cancelar "${votacion.Titulo}"? Los votos ya registrados se conservarán como histórico, pero no se podrán emitir nuevos votos.`,
                    ejecutarCancelacion
                  );
                };

                const elegirGanadora = (propuesta) => {
                  if (!puedeDesempatar || eligiendoGanadoraId) return;
                  confirmar(
                    "Elegir ganadora",
                    `¿Agregar "${propuesta.Texto}" al itinerario? Las demás opciones se van a descartar.`,
                    async () => {
                      try {
                        setEligiendoGanadoraId(votacion.IdVotacion);
                        await resolverEmpateVotacion(votacion.IdVotacion, propuesta.IdPropuesta);
                        const data = await getResultadosVotacion(votacion.IdVotacion);
                        setResultadosPorVotacion((prev) => ({
                          ...prev,
                          [votacion.IdVotacion]: data,
                        }));
                        await loadVotaciones();
                        cargarSugerencias();
                        loadTripDetail({ silencioso: true });
                        avisar("¡Listo!", "La actividad elegida se agregó al itinerario.");
                      } catch (error) {
                        avisar(
                          "No se pudo elegir la ganadora",
                          error.message || "Ocurrió un error. Intentá nuevamente."
                        );
                        if (error?.status === 409) {
                          setResultadosPorVotacion((prev) => {
                            const { [votacion.IdVotacion]: _descartado, ...resto } = prev;
                            return resto;
                          });
                          loadVotaciones();
                          cargarSugerencias();
                        }
                      } finally {
                        setEligiendoGanadoraId(null);
                      }
                    }
                  );
                };

                return (
                  <View key={votacion.IdVotacion} style={styles.sectionCard}>
                    <View
                      style={{
                        flexDirection: "row",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                      }}
                    >
                      <Text
                        style={[
                          styles.sectionHeading,
                          { fontSize: 18, flex: 1 },
                        ]}
                      >
                        {votacion.Titulo}
                      </Text>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <StatusPill
                          tone={estadoVotacion}
                          style={{
                            paddingHorizontal: 6,
                            paddingVertical: 6,
                            borderRadius: 6,
                          }}
                          textStyle={{
                            fontSize: 10,
                            textTransform: "uppercase",
                          }}
                        >
                          {estadoLabel}
                        </StatusPill>
                        <View
                          style={{
                            backgroundColor:
                              votacion.Tipo === "opcion_unica"
                                ? "#e0f2fe"
                                : "#efe8ff",
                            padding: 6,
                            borderRadius: 6,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 10,
                              fontWeight: "700",
                              color:
                                votacion.Tipo === "opcion_unica"
                                  ? "#0369a1"
                                  : "#6b21a8",
                            }}
                          >
                            {votacion.Tipo === "opcion_unica" ? "ÚNICA" : "MÚLTIPLE"}
                          </Text>
                        </View>
                      </View>
                    </View>

                    {estadoVotacion === "abierta" && fechaCierreTexto ? (
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 4,
                          marginTop: 6,
                        }}
                      >
                        <FontAwesome6
                          name="clock"
                          size={11}
                          color={colors.textSecondary}
                        />
                        <Text
                          style={{
                            color: colors.textSecondary,
                            fontSize: 12,
                            fontWeight: "600",
                          }}
                        >
                          Cierra: {fechaCierreTexto}
                        </Text>
                      </View>
                    ) : null}

                    <View style={{ marginTop: 15, gap: 10 }}>
                      {mostrarResultados ? (
                        (() => {
                          const resultado = resultadosPorVotacion[votacion.IdVotacion];
                          if (!resultado) {
                            return <ActivityIndicator color={colors.primary} />;
                          }
                          if (resultado.error) {
                            return (
                              <Text
                                style={{
                                  color: colors.danger,
                                  fontWeight: "600",
                                  fontSize: 13,
                                }}
                              >
                                {resultado.error}
                              </Text>
                            );
                          }
                          return (
                            <ResultadosVotacion
                              resultados={resultado}
                              votacion={votacion}
                              mostrarGanador={esCerrada}
                              totalParticipantes={participantItems.length}
                              titulo={votacion.Titulo}
                              onElegirOpcion={puedeCambiarVoto ? cambiarVoto : undefined}
                              cambiandoVoto={cambiandoVotoId === votacion.IdVotacion}
                              puedeDesempatar={puedeDesempatar}
                              eligiendo={eligiendoGanadoraId === votacion.IdVotacion}
                              onElegirGanadora={elegirGanadora}
                            />
                          );
                        })()
                      ) : (
                        votacion.Propuestas.map((propuesta) => {
                          const marcada = opcionesElegidas.includes(
                            propuesta.IdPropuesta
                          );
                          return (
                            <Pressable
                              key={propuesta.IdPropuesta}
                              disabled={votacion.YaVoto || finalizada}
                              onPress={() =>
                                togglePropuesta(propuesta.IdPropuesta, votacion.Tipo)
                              }
                              style={{
                                flexDirection: "row",
                                alignItems: "center",
                                padding: 12,
                                borderWidth: 1,
                                borderColor: marcada ? colors.primary : colors.border,
                                borderRadius: radii.md,
                                backgroundColor: marcada ? "#f0f4f8" : colors.surface,
                              }}
                            >
                              <View
                                style={{
                                  width: 18,
                                  height: 18,
                                  borderRadius:
                                    votacion.Tipo === "opcion_unica" ? 9 : 4,
                                  borderWidth: 2,
                                  borderColor: marcada
                                    ? colors.primary
                                    : colors.textMuted,
                                  marginRight: 10,
                                  justifyContent: "center",
                                  alignItems: "center",
                                }}
                              >
                                {marcada && (
                                  <View
                                    style={{
                                      width: 10,
                                      height: 10,
                                      borderRadius:
                                        votacion.Tipo === "opcion_unica" ? 5 : 2,
                                      backgroundColor: colors.primary,
                                    }}
                                  />
                                )}
                              </View>
                              <Text style={{ color: colors.textPrimary, flex: 1 }}>
                                {propuesta.Texto}
                              </Text>
                            </Pressable>
                          );
                        })
                      )}
                    </View>

                    <View style={{ marginTop: 15 }}>
                      {esCancelada ? (
                        <Text
                          style={{
                            color: colors.textMuted,
                            fontWeight: "600",
                            fontSize: 13,
                          }}
                        >
                          🚫 Esta votación fue cancelada por su creador.
                        </Text>
                      ) : esCerrada || puedeCambiarVoto ? null : votacion.YaVoto ? (
                        <Text
                          style={{
                            color: colors.success,
                            fontWeight: "600",
                            fontSize: 13,
                          }}
                        >
                          ✓ Ya registraste tu voto en esta decisión grupal.
                        </Text>
                      ) : lock.canEdit("votaciones") ? (
                        <PrimaryButton
                          label={enviandoEsteVoto ? "Enviando..." : "Confirmar voto"}
                          onPress={registrarVoto}
                          disabled={enviandoEsteVoto}
                          style={{ marginTop: 5 }}
                        />
                      ) : null}

                      {puedeCancelar ? (
                        <Pressable
                          onPress={cancelarEstaVotacion}
                          disabled={cancelandoEstaVotacion}
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 6,
                            marginTop: 10,
                            paddingVertical: 10,
                            opacity: cancelandoEstaVotacion ? 0.6 : 1,
                          }}
                        >
                          <FontAwesome6 name="ban" size={12} color={colors.danger} />
                          <Text
                            style={{
                              color: colors.danger,
                              fontWeight: "700",
                              fontSize: 13,
                            }}
                          >
                            {cancelandoEstaVotacion
                              ? "Cancelando..."
                              : "Cancelar votación"}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </View>
          ) : null}

          {activeTab === "grupo" ? (
            <View style={styles.sectionStack}>
              <View style={[styles.sectionCard, styles.groupCard]}>
                <View style={styles.groupHeaderRow}>
                  <Text style={styles.sectionHeading}>Grupo del viaje</Text>
                  {canInviteToGroup ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setShowInvitePanel((prev) => !prev);
                        setParticipantSearch("");
                        setParticipantMessage("");
                      }}
                      style={[styles.inviteToggle, showInvitePanel && styles.inviteToggleOpen]}
                      testID="group-invite-toggle"
                    >
                      <FontAwesome6
                        color={showInvitePanel ? colors.primary : colors.textInverse}
                        name={showInvitePanel ? "xmark" : "user-plus"}
                        size={12}
                      />
                      <Text
                        style={[
                          styles.inviteToggleText,
                          showInvitePanel && styles.inviteToggleTextOpen,
                        ]}
                      >
                        {showInvitePanel ? "Cerrar" : "Invitar"}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>

                {canInviteToGroup && showInvitePanel ? (
                  <View
                    collapsable={false}
                    ref={invitePanelRef}
                    style={styles.invitePanel}
                    testID="grupo-invite-panel"
                  >
                    <ParticipantSearch
                      canInviteExternal={canInviteExternal}
                      message={participantMessage}
                      onInviteExternal={handleAddExternalInvite}
                      onSearchChange={setParticipantSearch}
                      onSelectUser={handleAddParticipant}
                      search={participantSearch}
                      showLabel={false}
                      suggestions={selectableUsers}
                      onFocus={mostrarBuscadorInvitar}
                    />
                    {trip.status === "activo" ? <TripInvitationLink tripId={trip.id} /> : null}
                  </View>
                ) : null}


                {isAdmin ? (
                  <SegmentedControl
                    onChange={setGroupView}
                    options={[
                      {
                        id: "participantes",
                        label: `Participantes · ${participantesActivos.length}`,
                      },
                      {
                        id: "invitaciones",
                        label: "Invitaciones",
                        badge: pendingSentInvitationsCount,
                      },
                    ]}
                    testID="group-view"
                    value={groupView}
                  />
                ) : null}

                {isAdmin && groupView === "invitaciones" ? (
                  <SentInvitationsList
                    invitations={sentInvitations}
                    loading={sentInvitationsLoading}
                    error={sentInvitationsError}
                    onRetry={loadSentInvitations}
                    onCancel={
                      lock.canEdit("participantes") ? handleCancelSentInvitation : undefined
                    }
                    onResend={
                      lock.canEdit("participantes") ? handleResendInvitation : undefined
                    }
                  />
                ) : (
                  <GroupMemberList
                    canManage={isAdmin && lock.canEdit("participantes") && !transfiriendoAdministracion && !mutatingParticipants}
                    members={isAdmin ? participantesActivos : groupMembersForViewer}
                    onRemove={handleRemoveParticipant}
                    onTransferAdministration={trip.status === "activo" && lock.canEdit("participantes") ? handleTransferAdministration : undefined}
                  />
                )}
                {transfiriendoAdministracion ? (
                  <View accessibilityLiveRegion="polite">
                    <ActivityIndicator color={colors.primary} />
                    <Text style={styles.sectionCopy}>Transfiriendo organización…</Text>
                  </View>
                ) : null}
              </View>

              {lock.canEdit("participantes") ? (
                <View style={[styles.sectionCard, { marginTop: spacing.md }]}>
                  <Pressable
                    disabled={transfiriendoAdministracion}
                    onPress={() => {
                      if (isUserAdmin && eligibleNewAdmins.length > 0) {
                        setNuevoAdminId(null);
                        setShowLeaveModal(true);
                      } else {
                        handleLeaveTripPress();
                      }
                    }}
                    style={({ pressed }) => [
                      styles.logoutButton,
                      pressed && styles.logoutButtonPressed,
                    ]}
                  >
                    <FontAwesome6
                      name="arrow-right-from-bracket"
                      size={16}
                      color={colors.danger}
                    />
                    <Text style={styles.logoutText}>Abandonar viaje</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      </ScrollView>

      {activeTab === "itinerario" && lock.canEdit("itinerario") && diaParaSugerir ? (
        <TripAssistantButton
          label="Sugerir con IA"
          accessibilityLabel="Sugerir actividades con IA"
          testID="suggest-activities-fab"
          onPress={() => abrirSugerencias(diaParaSugerir.dayId)}
        />
      ) : null}

      {mutatingParticipants ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator color={colors.primary} size="large" />
        </View>
      ) : null}

      {activityFeedback ? (
        <View
          accessibilityLiveRegion="polite"
          pointerEvents="none"
          style={[
            styles.activityFeedback,
            !activityFeedback.success && styles.activityFeedbackError,
          ]}
        >
          <Text style={styles.activityFeedbackText}>{activityFeedback.message}</Text>
        </View>
      ) : null}

      <AddActivityScreen
        dayLabel={activityModalDay?.label}
        tripId={trip?.id}
        onClose={() => setActivityModalDay(null)}
        onSubmit={handleCreateActivity}
        visible={!!activityModalDay}
        activityToEdit={activityModalDay?.activity}
        onCancelEdit={(activityId) => {
          finalizarEdicionActividad(activityId);
        }}
        dias={itinerarioDias}
        diaActualId={activityModalDay?.id ?? null}
        destinos={trip?.destinations}
        fechaInicio={trip?.startDate}
        fechaFin={trip?.endDate}
      />
      <AddTrasladoScreen
        visible={!!trasladoModal}
        tramo={trasladoModal?.tramo ?? null}
        actividad={trasladoModal?.actividad ?? null}
        tramosLibres={tramosSinAgendar(trip?.traslados)}
        dias={itinerarioDias}
        destinos={trip?.destinations}
        esAdmin={isAdmin}
        puedeCambiarRecorrido={lock.canEdit("viaje")}
        nombreAdministrador={trip?.admin?.nombreCompleto ?? ""}
        onCambiarRecorrido={cambiarRecorrido}
        onSubmit={guardarTraslado}
        onEliminar={eliminarTraslado}
        onClose={cerrarTraslado}
      />
      <CompleteFreeDaysScreen
        visible={showDiasLibresModal}
        tripId={trip?.id}
        tripTitle={trip?.title}
        onClose={() => setShowDiasLibresModal(false)}
        onGenerado={cargarSugerencias}
      />
      <ExportarItinerarioModal
        visible={showExportar}
        onClose={() => setShowExportar(false)}
        tripId={trip?.id}
        tripTitle={trip?.title}
        dias={itinerarioDias}
      />
      <ActivitySuggestionsScreen
        visible={showSugerenciasModal}
        tripId={trip?.id}
        tripTitle={trip?.title}
        dias={itinerarioDias}
        initialDayId={sugerenciasDayId}
        initialFranja={sugerenciasFranja}
        onClose={cerrarSugerencias}
        onGenerado={cargarSugerencias}
        onCrearManual={(dayId) => {
          const dia = itinerarioDias.find((item) => item.dayId === dayId);
          cerrarSugerencias();
          if (dia) {
            setTimeout(
              () =>
                setActivityModalDay({
                  id: dia.dayId,
                  label: `${dia.dayDateText} · Día ${dia.dayIndex}`,
                }),
              350
            );
          }
        }}
      />
      <AddGastoScreen
        visible={showAddGastoModal || !!gastoEnEdicion}
        gastoAEditar={gastoEnEdicion}
        IdViaje={trip?.id}
        Moneda={trip?.currency}
        FechaInicioViaje={trip?.startDate}
        FechaFinViaje={trip?.endDate}
        puedeEscanear={!lock.isFinished && !sinConexion}
        onClose={() => {
          setShowAddGastoModal(false);
          setGastoEnEdicion(null);
        }}
        onGastoCreado={() => {
          loadSettlement();
          loadExpenses();
        }}
      />
      <MyBalanceBreakdownModal
        data={miSaldo.data}
        error={miSaldo.error}
        loading={miSaldo.loading}
        visible={miSaldo.visible}
        onClose={cerrarMiSaldo}
        onRetry={cargarMiSaldo}
      />
      <ExpenseDetailModal
        visible={!!detalleGasto}
        gasto={detalleGasto?.gasto}
        loading={detalleGasto?.loading}
        error={detalleGasto?.error}
        currentUserId={currentUser?.id}
        onClose={cerrarDetalleGasto}
        onRetry={() => detalleGasto && cargarDetalleGasto(detalleGasto.id)}
        onEdit={editarGasto}
        canDelete={lock.canEdit("gastos")}
        onDelete={eliminarGastoDesdeDetalle}
        deleting={deletingExpenseId != null && deletingExpenseId === detalleGasto?.id}
      />
      <CrearVotacionScreen
        visible={showCrearVotacionModal}
        onClose={() => setShowCrearVotacionModal(false)}
        IdViaje={trip?.id}
        onVotacionCreada={(nuevaVotacion) => {
          setVotacionesActivas((prev) => [
            nuevaVotacion,
            ...prev.filter((v) => v.IdVotacion !== nuevaVotacion.IdVotacion),
          ]);
        }}
      />
            <DocumentsScreen
        visible={showAddDocumentModal}
        onClose={() => {
          setShowAddDocumentModal(false);
          setTareaDocumento(null);
        }}
        tripId={trip?.id}
        tripMoneda={trip?.currency}
        tripFechaInicio={trip?.startDate}
        tripFechaFin={trip?.endDate}
        tarea={tareaDocumento}
        puedeGuardarOffline={puedeGuardarOffline}
        onDocumentoSubido={async (documentoSubido, opciones) => {
          let resultado;
          if (opciones?.guardarOffline) {
            resultado = await guardarOfflineDocumentoSubido(
              documentoSubido,
              opciones.nombreArchivo
            );
          }
          loadDocumentos();
          if (tareaDocumento) {
            loadChecklists();
            if (tareaDocumento.IdActividad) refrescarActividades();
          }
          return resultado;
        }}
      />
      <EditDocumentScreen
        visible={!!documentoAEditar}
        onClose={() => setDocumentoAEditar(null)}
        tripId={trip?.id}
        documento={documentoAEditar}
        onDocumentoEditado={() => loadDocumentos()}
      />
      <GuardarInformacionScreen
        visible={showInfoModal}
        onClose={() => setShowInfoModal(false)}
        tripId={trip?.id}
        item={infoItemToEdit}
        onItemGuardado={(guardado) => {
          if (infoItemToEdit) {
            setRepositorioItems((prev) =>
              prev.map((i) =>
                i.IdItemRepositorio === guardado.IdItemRepositorio ? guardado : i
              )
            );
          } else {
            setRepositorioItems((prev) => [guardado, ...prev]);
          }
        }}
      />
      <CrearChecklistScreen
        visible={showCrearChecklistModal}
        onClose={() => {
          setShowCrearChecklistModal(false);
          setChecklistAEditar(null);
        }}
        tripId={trip?.id}
        checklistToEdit={checklistAEditar}
        participantes={participantesActivos}
        currentUserId={currentUser?.id}
        onChecklistGuardado={(checklistGuardado, esEdicion) => {
          if (!checklistGuardado) {
            loadChecklists();
            return;
          }
          if (esEdicion) {
            setChecklists((prev) =>
              prev.map((c) => (c.IdChecklist === checklistGuardado.IdChecklist ? checklistGuardado : c))
            );
          } else {
            setChecklists((prev) => agregarChecklistSinDuplicar(prev, checklistGuardado));
          }
        }}
      />

      <Modal
        animationType="fade"
        transparent
        visible={!!mapaModalData}
        onRequestClose={() => setMapaModalData(null)}
      >
        <Pressable
          style={styles.mapPopupOverlay}
          onPress={() => setMapaModalData(null)}
        >
          <Pressable
            style={styles.mapPopupCard}
            onPress={(event) => event.stopPropagation()}
          >
            <View style={styles.mapPopupHeader}>
              <Text style={[styles.sectionHeading, { fontSize: 18 }]}>
                Recorrido del día
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cerrar mapa"
                hitSlop={8}
                onPress={() => setMapaModalData(null)}
                style={styles.mapPopupCloseButton}
              >
                <FontAwesome6 name="xmark" size={16} color={colors.textSecondary} />
              </Pressable>
            </View>

            {mapaModalData ? (
              <>
                <View style={styles.mapPopupMapWrapper}>
                  <MapCanvas
                    fullscreen
                    initialCenter={computeCenterFromMarkers(mapaModalData.routeMarkers)}
                    markers={mapaModalData.routeMarkers}
                    routePolyline={mapaModalData.ruta.polilineaCodificada}
                  />
                </View>

                <Pressable
                  style={styles.openGoogleMapsButton}
                  onPress={() =>
                    abrirGoogleMaps(
                      mapaModalData.dayId,
                      mapaModalData.actividadesConUbicacion,
                      mapaModalData.ruta
                    )
                  }
                >
                  <FontAwesome6
                    name="map-location-dot"
                    size={14}
                    color={colors.textInverse}
                  />
                  <Text style={styles.openGoogleMapsText}>Abrir en Google Maps</Text>
                </Pressable>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        animationType="fade"
        transparent={true}
        visible={showOptionsMenu}
        onRequestClose={() => setShowOptionsMenu(false)}
      >
        <Pressable
          style={styles.menuOverlay}
          onPress={() => setShowOptionsMenu(false)}
        >
          <View style={styles.menuContainer}>
            <Pressable
              style={({ pressed }) => [
                styles.menuItem,
                pressed && styles.menuItemPressed,
              ]}
              onPress={() => {
                setShowOptionsMenu(false);
                setShowDeleteModal(true);
              }}
            >
              <FontAwesome6
                name="trash-can"
                size={14}
                color={colors.danger || "#ef4444"}
              />
              <Text style={styles.menuItemText}>Eliminar viaje</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      <Modal
        animationType="fade"
        transparent={true}
        visible={showDeleteModal}
        onRequestClose={() => setShowDeleteModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalIconContainer}>
              <FontAwesome6
                name="trash-can"
                size={22}
                color={colors.danger || "#ef4444"}
              />
            </View>
            <Text style={styles.modalTitle}>¿Dar de baja viaje?</Text>
            <Text style={styles.modalMessage}>
              Esta acción eliminará el viaje "{trip?.title}". Una vez eliminado, ninguno de los
              participantes podrá volver a acceder a la información.
            </Text>
            <View style={{ height: 10 }} />
            <View style={styles.modalActions}>
              <Pressable
                style={[styles.modalButton, styles.modalButtonCancel]}
                onPress={() => setShowDeleteModal(false)}
              >
                <Text style={styles.modalButtonTextCancel}>Conservar</Text>
              </Pressable>
              <Pressable
                style={[styles.modalButton, styles.modalButtonConfirm]}
                onPress={handleConfirmDelete}
              >
                <Text style={styles.modalButtonTextConfirm}>Eliminar</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        animationType="fade"
        transparent={true}
        visible={!!activityEditMessage}
        onRequestClose={() => setActivityEditMessage("")}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setActivityEditMessage("")}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalIconContainer}>
              <FontAwesome6
                name="triangle-exclamation"
                size={22}
                color={colors.danger || "#ef4444"}
              />
            </View>

            <Text style={styles.modalTitle}>Actividad en edición</Text>
            <Text style={styles.modalMessage}>{activityEditMessage}</Text>

            <Pressable
              style={styles.activityEditOkButton}
              onPress={() => setActivityEditMessage("")}
            >
              <Text style={styles.activityEditOkButtonText}>Entendido</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      <Modal
        animationType="fade"
        transparent={true}
        visible={showLeaveModal}
        onRequestClose={() => setShowLeaveModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalIconContainer}>
              <FontAwesome6 name="user-shield" size={22} color={colors.primary} />
            </View>
            <Text style={styles.modalTitle}>Transferir organización</Text>
            <Text style={styles.modalMessage}>
              Sos el administrador de este viaje. Antes de abandonarlo, debés designar a otro
              participante como nuevo administrador:
            </Text>

            <ScrollView style={{ width: "100%", maxHeight: 150, marginBottom: 15 }}>
              {eligibleNewAdmins.map((p) => {
                const pId = p.id ?? p.IdUsuario;
                const isSelected = Number(nuevoAdminId) === Number(pId);
                return (
                  <Pressable
                    key={pId}
                    testID={`admin-candidate-${pId}`}
                    onPress={() => setNuevoAdminId(pId)}
                    style={{
                      padding: 10,
                      marginVertical: 4,
                      borderRadius: radii.md,
                      backgroundColor: isSelected ? colors.surfaceAlt : colors.surface,
                      borderWidth: 1,
                      borderColor: isSelected ? colors.primary : colors.border,
                    }}
                  >
                    <Text
                      style={{
                        fontWeight: isSelected ? "bold" : "normal",
                        color: colors.textPrimary,
                      }}
                    >
                      {p.nombreCompleto || p.Nombre || p.email}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={styles.modalActions}>
              <Pressable
                style={[styles.modalButton, styles.modalButtonCancel]}
                onPress={() => {
                  setShowLeaveModal(false);
                  setNuevoAdminId(null);
                }}
              >
                <Text style={styles.modalButtonTextCancel}>Cancelar</Text>
              </Pressable>
              <Pressable
                style={[styles.modalButton, styles.modalButtonConfirm]}
                onPress={() => ejecutarSalidaViaje(nuevoAdminId)}
                disabled={leavingTrip}
              >
                <Text style={styles.modalButtonTextConfirm}>
                  {leavingTrip ? "Saliendo..." : "Confirmar salida"}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <Modal
        animationType="fade"
        transparent={true}
        visible={!!gastoParaEliminar}
        onRequestClose={() => setGastoParaEliminar(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalIconContainer}>
              <FontAwesome6 name="trash-can" size={22} color={colors.danger || "#ef4444"} />
            </View>
            <Text style={styles.modalTitle}>Eliminar gasto</Text>
            <Text style={styles.modalMessage}>
              ¿Seguro que querés eliminar "{gastoParaEliminar?.Nombre}"? Este gasto tiene un comprobante guardado en el repositorio. ¿Qué querés hacer con el archivo adjunto?
            </Text>
            <View style={{ width: "100%", gap: 10 }}>
              <Pressable
                style={[styles.modalButton, { backgroundColor: colors.danger || "#ef4444" }]}
                onPress={() => ejecutarBorradoGasto(gastoParaEliminar?.IdGasto, true)}
              >
                <Text style={styles.modalButtonTextConfirm}>Eliminar ambos</Text>
              </Pressable>
              <Pressable
                style={[styles.modalButton, { backgroundColor: colors.primary }]}
                onPress={() => ejecutarBorradoGasto(gastoParaEliminar?.IdGasto, false)}
              >
                <Text style={styles.modalButtonTextConfirm}>Conservar comprobante</Text>
              </Pressable>
              <Pressable
                style={[styles.modalButton, styles.modalButtonCancel]}
                onPress={() => setGastoParaEliminar(null)}
              >
                <Text style={styles.modalButtonTextCancel}>Cancelar</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <Modal
        animationType="fade"
        transparent={true}
        visible={!!comprobanteViendo}
        onRequestClose={() => setComprobanteViendo(null)}
      >
        <View style={styles.viewerOverlay}>
          <View style={styles.viewerHeader}>
            <Text style={styles.viewerTitle} numberOfLines={1}>
              {comprobanteViendo?.NombreComprobante || "Comprobante"}
            </Text>
            <Pressable
              hitSlop={10}
              onPress={() => setComprobanteViendo(null)}
              style={styles.viewerCloseButton}
            >
              <FontAwesome6 name="xmark" size={20} color="#fff" />
            </Pressable>
          </View>

          <View style={styles.viewerContent}>
            {comprobanteViendo?.NombreComprobante?.toLowerCase().endsWith('.pdf') ? (
              <View style={{ alignItems: 'center', justifyContent: 'center', padding: 20 }}>
                <FontAwesome6 name="file-pdf" size={50} color="#94a3b8" style={{ marginBottom: 16 }} />
                <Text style={{ color: '#fff', fontSize: 15, textAlign: 'center', lineHeight: 22 }}>
                  El visor no soporta archivos PDF.{'\n'}Por favor, descargá el comprobante para verlo.
                </Text>
              </View>
            ) : comprobanteViendo?.UrlComprobante && !comprobanteError ? (
              <Image
                source={{ uri: comprobanteViendo.UrlComprobante.replace(/ /g, "%20") }}
                style={{ width: winW, height: winH * 0.6 }}
                resizeMode="contain"
                onError={() => setComprobanteError(true)}
              />
            ) : (
              <Text style={{ color: "#fff", textAlign: "center", padding: 20 }}>
                No se pudo mostrar el comprobante. Podés descargarlo con el botón de abajo.
              </Text>
            )}
          </View>

          <View style={styles.viewerFooter}>
            <PrimaryButton
              label={descargandoComprobanteId === comprobanteViendo?.IdGasto ? "Descargando..." : "Descargar comprobante"}
              icon="download"
              iconPosition="left"
              disabled={descargandoComprobanteId === comprobanteViendo?.IdGasto}
              onPress={() => handleDescargarComprobante(comprobanteViendo)}
            />
          </View>
        </View>
      </Modal>
      <Modal
        animationType="fade"
        transparent={true}
        visible={!!visorOffline}
        onRequestClose={() => setVisorOffline(null)}
      >
        <View style={styles.viewerOverlay}>
          <View style={styles.viewerHeader}>
            <Text style={styles.viewerTitle} numberOfLines={1}>
              {visorOffline?.nombre || "Documento"}
            </Text>
            <Pressable
              hitSlop={10}
              onPress={() => setVisorOffline(null)}
              style={styles.viewerCloseButton}
              testID="visor-offline-cerrar"
            >
              <FontAwesome6 name="xmark" size={20} color="#fff" />
            </Pressable>
          </View>

          <View style={styles.viewerContent}>
            {visorOffline ? (
              <Image
                source={{ uri: visorOffline.uri }}
                style={{ width: winW, height: winH * 0.7 }}
                resizeMode="contain"
                testID="visor-offline-imagen"
              />
            ) : null}
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingBottom: 132,
  },
  activityFeedback: {
    position: "absolute",
    right: spacing.lg,
    bottom: 100,
    left: spacing.lg,
    zIndex: 20,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
  },
  activityFeedbackError: {
    backgroundColor: colors.danger,
  },
  activityFeedbackText: {
    ...textStyles.bodyStrong,
    color: colors.textInverse,
    textAlign: "center",
  },
  hero: {
    minHeight: 300,
  },
  heroImage: {
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  heroGradient: {
    minHeight: 300,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
    justifyContent: "space-between",
  },
  heroActions: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  heroActionsRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  heroContent: {
    marginTop: spacing.xxxl,
  },
  heroMeta: {
    ...textStyles.meta,
    color: "#dde7fb",
    fontSize: 15,
  },
  heroTitle: {
    ...textStyles.screenTitle,
    color: colors.textInverse,
    marginTop: spacing.xs,
  },
  heroSubtitle: {
    ...textStyles.body,
    color: "#f1f6ff",
    marginTop: spacing.xxs,
  },
  heroFooter: {
    marginTop: spacing.lg,
  },
  tabBar: {
    flexDirection: "row",
    flexWrap: "nowrap",
    justifyContent: "space-between",
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  tabButton: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    minWidth: 0,
    paddingHorizontal: 4,
    paddingVertical: 8,
    borderRadius: radii.md,
  },
  tabButtonActive: {
    backgroundColor: colors.primary,
  },
  tabText: {
    ...textStyles.nav,
    fontSize: 10,
    color: colors.textSecondary,
  },
  tabTextActive: {
    color: colors.accent,
  },
  body: {
    backgroundColor: colors.background,
    padding: spacing.lg,
    gap: spacing.md,
  },
  summaryContainer: {
    gap: spacing.md,
  },
  summaryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  summaryCard: {
    ...surfaces.card,
    width: "48%",
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.xl || 18,
  },
  summaryIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.xxs,
  },
  summaryValue: {
    ...textStyles.bodyStrong,
    color: colors.primary,
    fontSize: 20,
    fontWeight: "800",
    textAlign: "center",
    marginTop: 2,
  },
  summaryLabel: {
    ...textStyles.meta,
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
    textAlign: "center",
  },
  progressCard: {
    ...surfaces.card,
    padding: spacing.lg,
    borderRadius: radii.xl || 18,
    gap: spacing.xs,
  },
  progressHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  progressTitle: {
    ...textStyles.bodyStrong,
    color: colors.primary,
    fontSize: 16,
  },
  progressPercent: {
    ...textStyles.bodyStrong,
    color: colors.primary,
    fontSize: 16,
    fontWeight: "700",
  },
  progressBarTrack: {
    height: 8,
    backgroundColor: colors.surfaceAlt || "#ebe6df",
    borderRadius: 4,
    overflow: "hidden",
    marginVertical: 4,
  },
  progressBarFill: {
    height: "100%",
    backgroundColor: colors.accent,
    borderRadius: 4,
  },
  progressHint: {
    ...textStyles.meta,
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  quickAccessStack: {
    gap: spacing.sm,
  },
  quickAccessRow: {
    ...surfaces.card,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.lg || 16,
  },
  quickAccessRowPressed: {
    opacity: 0.7,
    backgroundColor: colors.surfaceAlt,
  },
  quickAccessLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  quickAccessIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  quickAccessTitle: {
    ...textStyles.bodyStrong,
    color: colors.primary,
    fontSize: 15,
  },
  quickAccessSub: {
    ...textStyles.meta,
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  itinerarioHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  exploreIconRound: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  exploreIconPressed: {
    backgroundColor: colors.surfaceAlt,
  },
  freeDaysBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radii.lg || 16,
    backgroundColor: "#fdf3d6",
    borderWidth: 1,
    borderColor: colors.accent,
  },
  freeDaysBannerPressed: {
    opacity: 0.75,
  },
  freeDaysIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accent,
  },
  freeDaysContent: {
    flex: 1,
  },
  freeDaysTitle: {
    ...textStyles.bodyStrong,
    color: colors.primary,
    fontSize: 14,
  },
  freeDaysSubtitle: {
    ...textStyles.meta,
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 1,
  },
  loadingWrap: {
    position: "absolute",
    top: 0,
    right: 0,
    left: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(247,242,232,0.35)",
    zIndex: 10,
  },
  dayCard: {
    ...surfaces.card,
    padding: spacing.lg,
  },
  dayCardEnViaje: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.borderStrong,
  },
  dayChip: {
    marginTop: spacing.xxs,
  },
  dayCardCompact: {
    paddingVertical: spacing.md,
  },
  dayHeader: {
    flexDirection: "row",
    alignItems: "center",
  },
  dayIndex: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceAlt,
  },
  dayIndexActive: {
    backgroundColor: colors.primary,
  },
  dayIndexText: {
    ...textStyles.bodyStrong,
    color: colors.primary,
  },
  dayIndexTextActive: {
    color: colors.textInverse,
  },
  dayTitleWrap: {
    flex: 1,
    marginLeft: spacing.md,
  },
  dayTitle: {
    ...textStyles.bodyStrong,
    color: colors.primary,
    fontSize: 18,
  },
  daySubtitle: {
    ...textStyles.meta,
    color: colors.textSecondary,
    marginTop: spacing.xxs,
  },
  dayTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    flexWrap: "wrap",
  },
  dayTodayPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: colors.primary,
  },
  dayTodayText: {
    ...textStyles.meta,
    color: colors.textInverse,
    fontWeight: "700",
    fontSize: 10,
    letterSpacing: 0.4,
  },
  dayAgenda: {
    marginTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  sectionStack: {
    gap: spacing.md,
  },
  sectionCard: {
    ...surfaces.card,
    padding: spacing.lg,
  },
  sectionHeading: {
    ...textStyles.tripTitle,
    color: colors.primary,
    fontSize: 22,
  },
  sectionCopy: {
    ...textStyles.body,
    color: colors.textSecondary,
    marginTop: spacing.sm,
  },
  groupCard: {
    gap: spacing.md,
  },
  groupHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  inviteToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    borderWidth: 1,
    borderColor: colors.primary,
    paddingHorizontal: spacing.sm,
    paddingVertical: 7,
  },
  inviteToggleOpen: {
    backgroundColor: colors.surface,
  },
  inviteToggleText: {
    ...textStyles.meta,
    color: colors.textInverse,
    fontWeight: "700",
  },
  inviteToggleTextOpen: {
    color: colors.primary,
  },
  settlementError: {
    ...textStyles.meta,
    color: colors.danger,
    marginTop: spacing.sm,
  },
  fullButton: {
    marginTop: spacing.lg,
  },
  menuOverlay: {
    flex: 1,
    alignItems: "flex-end",
    paddingTop: Platform.OS === "ios" ? 68 : 52,
    paddingRight: spacing.lg,
  },
  menuContainer: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    minWidth: 180,
    paddingVertical: spacing.xs,
    elevation: 6,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  menuItemPressed: {
    backgroundColor: colors.surfaceAlt,
  },
  menuItemText: {
    ...textStyles.bodyStrong,
    color: colors.danger || "#ef4444",
    fontSize: 14,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(9, 19, 45, 0.7)",
    padding: spacing.xl,
  },
  modalContent: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.xl,
    alignItems: "center",
    width: "100%",
    maxWidth: 340,
    elevation: 5,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
  },
  modalIconContainer: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#ffeecf",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  modalTitle: {
    ...textStyles.tripTitle,
    color: colors.primary,
    fontSize: 20,
    marginBottom: spacing.xs,
  },
  modalMessage: {
    ...textStyles.body,
    color: colors.textSecondary,
    textAlign: "center",
    marginBottom: spacing.lg,
  },
  modalActions: {
    flexDirection: "row",
    gap: spacing.md,
    width: "100%",
  },
  modalButton: {
    flex: 1,
    height: 44,
    borderRadius: radii.md,
    justifyContent: "center",
    alignItems: "center",
  },
  modalButtonCancel: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
  },
  modalButtonConfirm: {
    backgroundColor: colors.danger || "#ef4444",
  },
  modalButtonTextCancel: {
    ...textStyles.bodyStrong,
    color: colors.textSecondary,
    fontSize: 14,
  },
  modalButtonTextConfirm: {
    ...textStyles.bodyStrong,
    color: colors.textInverse,
    fontSize: 14,
  },
  activityEditOkButton: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.lg,
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
  },
  activityEditOkButtonText: {
    color: colors.textInverse,
    fontSize: 15,
    fontWeight: "700",
  },
  logoutButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.danger,
    backgroundColor: colors.surface,
  },
  logoutButtonPressed: {
    opacity: 0.7,
  },
  logoutText: {
    ...textStyles.bodyStrong,
    color: colors.danger,
  },
  readOnlyBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.warningSurface,
    borderWidth: 1,
    borderColor: colors.warning,
  },
  offlineStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingVertical: 6,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.warningSurface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  offlineStripText: {
    ...textStyles.meta,
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
    color: colors.textSecondary,
  },
  finishedBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderLeftWidth: 4,
    borderLeftColor: colors.primary,
  },
  finishedStamp: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radii.pill,
    backgroundColor: colors.accent,
  },
  finishedStampText: {
    ...textStyles.meta,
    fontSize: 12,
    fontWeight: "700",
    color: colors.primary,
  },
  tabBadge: {
    position: "absolute",
    top: -4,
    right: -7,
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
  tabLockBadge: {
    width: 13,
    height: 13,
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.textMuted,
  },
  tabAttentionBadge: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.accentStrong,
  },
  readOnlyBannerContent: {
    flex: 1,
  },
  readOnlyBannerTitle: {
    ...textStyles.bodyStrong,
    color: colors.primary,
  },
  readOnlyBannerText: {
    ...textStyles.meta,
    color: colors.textSecondary,
    marginTop: spacing.xxs,
  },
  readOnlyBackButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    alignSelf: "flex-start",
    marginTop: spacing.sm,
    paddingVertical: spacing.xs,
  },
  readOnlyBackButtonText: {
    ...textStyles.bodyStrong,
    color: colors.primary,
    fontSize: 13,
  },
  mapPopupOverlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(9, 19, 45, 0.7)",
    padding: spacing.lg,
  },
  mapPopupCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    width: "100%",
    maxWidth: 480,
    elevation: 5,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
  },
  mapPopupHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.md,
  },
  mapPopupCloseButton: {
    padding: spacing.xs,
  },
  mapPopupMapWrapper: {
    width: "100%",
    height: 360,
    borderRadius: radii.lg || 16,
    overflow: "hidden",
    backgroundColor: colors.surfaceAlt,
  },
  openGoogleMapsButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    backgroundColor: colors.primary,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    marginTop: spacing.md,
  },
  openGoogleMapsText: {
    ...textStyles.bodyStrong,
    color: colors.textInverse,
    fontSize: 13,
  },
  checklistProgressCard: {
    backgroundColor: colors.primary,
    borderRadius: 20,
    padding: spacing.lg,
    gap: 8,
  },
  checklistProgressHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  checklistProgressTitle: {
    color: colors.textInverse,
    fontSize: 17,
    fontWeight: "700",
  },
  checklistProgressPercent: {
    color: colors.textInverse,
    fontSize: 26,
    fontWeight: "800",
  },
  checklistProgressBarTrack: {
    height: 8,
    backgroundColor: "rgba(255, 255, 255, 0.2)",
    borderRadius: 4,
    overflow: "hidden",
    marginVertical: 4,
  },
  checklistProgressBarFill: {
    height: "100%",
    backgroundColor: colors.accent,
    borderRadius: 4,
  },
  checklistProgressSub: {
    color: "#cbd5e1",
    fontSize: 13,
    fontWeight: "500",
  },
  checklistHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: spacing.xs,
    marginBottom: spacing.xxs,
  },
  checklistSectionTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: colors.primary,
    letterSpacing: 0.5,
  },
  checklistAddButton: {
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
  },
  checklistAddButtonText: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: "700",
  },
  viewerOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.92)",
    justifyContent: "space-between",
  },
  viewerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: Platform.OS === 'ios' ? 60 : 30,
    paddingHorizontal: 20,
    paddingBottom: 15,
    backgroundColor: "rgba(0, 0, 0, 0.6)",
    zIndex: 10,
    width: "100%",
  },
  viewerTitle: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "bold",
    flex: 1,
    marginRight: 15,
  },
  viewerCloseButton: {
    padding: 5,
  },
  viewerContent: {
    flex: 1,
    width: "100%",
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: 20,
  },
  viewerImage: {
    flex: 1,
    width: "100%",
    height: "100%",
  },
  viewerFooter: {
    padding: 20,
    paddingBottom: Platform.OS === 'ios' ? 40 : 20,
    backgroundColor: "rgba(0, 0, 0, 0.6)",
    zIndex: 10,
    width: "100%",
  },
  invitePanel: {
  gap: spacing.sm,
  },
  itineraryTopRow: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: spacing.sm,
  },
  freeDaysBannerEnFila: {
    flex: 1,
  },
  itinerarioHeaderSoloToggle: {
    justifyContent: "flex-end",
  },
  exportarBoton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.xs,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.lg || 16,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.background,
  },
  exportarBotonPressed: {
    backgroundColor: colors.surfaceAlt,
  },
  exportarBotonIzquierda: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  exportarBotonTexto: {
    ...textStyles.bodyStrong,
    color: colors.primary,
    fontSize: 15,
  },
  exportarBotonDetalle: {
    ...textStyles.meta,
    color: colors.primary,
    opacity: 0.75,
    fontSize: 12,
    marginTop: 2,
  },
  exploreTile: {
    width: 64,
    borderRadius: radii.lg || 16,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  exploreTileText: {
    ...textStyles.meta,
    color: colors.primary,
    fontSize: 11,
    fontWeight: "700",
  },
});