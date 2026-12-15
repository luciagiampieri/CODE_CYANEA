import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import * as Clipboard from "expo-clipboard";
import { Linking } from "react-native";

import TripDetailScreen from "../screens/TripDetailScreen";
import { appAlert } from "../components/ui/AppDialog";
import {
  guardarDocumentoOffline,
  guardarItinerarioOffline,
  listarDocumentosOffline,
  offlineDisponible,
  quitarDocumentoOffline,
} from "../database/offlineViajes";
import * as api from "../services/api";
import { ofrecerSubirDocumentoTarea } from "../utils/documentosTareas";
import { centerInScroll } from "../utils/scrollHelpers";

const mockProps = {};
let mockVista = "timeline";

function mockModulo(nombre, extras = {}) {
  return {
    __esModule: true,
    ...extras,
    default: (props) => {
      mockProps[nombre] = props;
      return null;
    },
  };
}

jest.mock("@react-navigation/native", () => ({
  ...jest.requireActual("@react-navigation/native"),
  useFocusEffect: (callback) => {
    const { useEffect } = require("react");
    useEffect(callback, [callback]);
  },
}));

jest.mock("expo-clipboard", () => ({ __esModule: true, setStringAsync: jest.fn() }));

jest.mock("../services/api", () => {
  const nombres = [
    "addTripParticipant",
    "onTripFinishedError",
    "emitirVoto",
    "modificarVoto",
    "cancelarVotacion",
    "resolverEmpateVotacion",
    "getCurrentUser",
    "getTripSettlement",
    "getTripDetail",
    "getItinerarySocketUrl",
    "getVotaciones",
    "getResultadosVotacion",
    "getProgresoVotacion",
    "getUsers",
    "getSentInvitations",
    "cancelSentInvitation",
    "markSettlementTransferPaid",
    "getMySettlementBalance",
    "rejectSettlementTransfer",
    "reportSettlementTransfer",
    "removeTripExternalInvitation",
    "removeTripParticipant",
    "rebuildTripSettlement",
    "deleteTrip",
    "updateActivity",
    "moveActivity",
    "getTripParticipants",
    "getExpenseCategories",
    "getTripExpenses",
    "getExpenseDetail",
    "deleteExpense",
    "getTripDocuments",
    "getDocumentCategories",
    "downloadTripDocument",
    "deleteTripDocument",
    "getRepositorioItems",
    "deleteRepositorioItem",
    "createActivity",
    "createTransfer",
    "hideTransfer",
    "updateTransfer",
    "deleteActivity",
    "generateTripRoute",
    "leaveTrip",
    "transferTripAdministration",
    "getChecklists",
    "getChecklistCategories",
    "deleteChecklist",
    "toggleChecklistCompletada",
    "getActivitySuggestions",
  ];
  return {
    __esModule: true,
    ...Object.fromEntries(nombres.map((nombre) => [nombre, jest.fn()])),
  };
});

jest.mock("../database/gastosLocal", () => ({
  guardarParticipantesEnCache: jest.fn(),
  guardarCategoriasEnCache: jest.fn(),
}));

jest.mock("../database/offlineViajes", () => ({
  esErrorDeRed: (error) => error instanceof TypeError,
  guardarDocumentoOffline: jest.fn(),
  guardarItinerarioOffline: jest.fn(),
  listarDocumentosOffline: jest.fn(),
  obtenerItinerarioOffline: jest.fn(),
  offlineDisponible: jest.fn(),
  quitarDocumentoOffline: jest.fn(),
}));

jest.mock("../hooks/useConexion", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("../hooks/useItinerarioViewPreference", () => ({
  __esModule: true,
  default: () => [mockVista, () => {}],
}));

jest.mock("../utils/scrollHelpers", () => ({ centerInScroll: jest.fn() }));
jest.mock("../utils/abrirPdfOffline", () => ({ abrirPdfOffline: jest.fn() }));
jest.mock("../utils/dialogosActividad", () => ({ avisoTareasAlEliminar: () => "" }));
jest.mock("../utils/documentosTareas", () => ({
  datosSubidaDesdeTarea: (tarea) => tarea,
  ofrecerSubirDocumentoTarea: jest.fn(),
}));

jest.mock("../components/ui/AppDialog", () => ({ __esModule: true, appAlert: jest.fn() }));
jest.mock("../components/ui/IconCircleButton", () => {
  const { Pressable } = require("react-native");
  return {
    __esModule: true,
    default: ({ icon, onPress }) => <Pressable onPress={onPress} testID={`icono-${icon}`} />,
  };
});
jest.mock("../components/ui/PrimaryButton", () => {
  const { Pressable, Text } = require("react-native");
  return {
    __esModule: true,
    default: ({ label, onPress }) => (
      <Pressable onPress={onPress} testID={`button-${label}`}>
        <Text>{label}</Text>
      </Pressable>
    ),
  };
});

jest.mock("../components/ui/AppModal", () => {
  const { View } = require("react-native");
  return {
    __esModule: true,
    default: ({ visible, children }) => (visible ? <View>{children}</View> : null),
  };
});

jest.mock("../components/ui/AvatarStack", () => mockModulo("AvatarStack"));
jest.mock("../components/ui/SegmentedControl", () => mockModulo("SegmentedControl"));
jest.mock("../components/map/MapCanvas", () => mockModulo("MapCanvas"));
jest.mock("../components/assistant/TripAssistantButton", () => mockModulo("TripAssistantButton"));
jest.mock("../components/trip/ParticipantSearch", () => mockModulo("ParticipantSearch"));
jest.mock("../components/trip/GroupMemberList", () => mockModulo("GroupMemberList"));
jest.mock("../components/trip/TripInvitationLink", () => mockModulo("TripInvitationLink"));
jest.mock("../components/trip/ExpenseSummaryCard", () => mockModulo("ExpenseSummaryCard"));
jest.mock("../components/trip/ExpenseList", () => mockModulo("ExpenseList"));
jest.mock("../components/trip/ExpenseDetailModal", () => mockModulo("ExpenseDetailModal"));
jest.mock("../components/trip/MyBalanceBreakdownModal", () => mockModulo("MyBalanceBreakdownModal"));
jest.mock("../components/trip/SettlementBalances", () => mockModulo("SettlementBalances"));
jest.mock("../components/trip/SettlementTransfers", () => mockModulo("SettlementTransfers"));
jest.mock("../components/trip/SentInvitationsList", () => mockModulo("SentInvitationsList"));
jest.mock("../components/trip/ResultadosVotacion", () => mockModulo("ResultadosVotacion"));
jest.mock("../components/trip/DocumentsByCategory", () =>
  mockModulo("DocumentsByCategory", { ID_TODAS: "todas" })
);
jest.mock("../components/trip/InformationByCategory", () =>
  mockModulo("InformationByCategory", { ID_TODAS: "todas" })
);
jest.mock("../components/trip/ChecklistsByCategory", () =>
  mockModulo("ChecklistsByCategory", { ID_TODAS: "todas" })
);
jest.mock("../components/trip/AccesosDestino", () => mockModulo("AccesosDestino"));
jest.mock("../components/trip/DayRouteSection", () => mockModulo("DayRouteSection"));
jest.mock("../components/trip/EncabezadoDestino", () =>
  mockModulo("EncabezadoDestino", { MarcaLlegada: () => null })
);
jest.mock("../components/trip/ChipDia", () => mockModulo("ChipDia"));
jest.mock("../components/trip/TrasladoCard", () => mockModulo("TrasladoCard"));
jest.mock("../components/trip/ItinerarioViewToggle", () => mockModulo("ItinerarioViewToggle"));
jest.mock("../components/trip/ItinerarioCalendarView", () => mockModulo("ItinerarioCalendarView"));
jest.mock("../components/trip/ExportarItinerarioModal", () => mockModulo("ExportarItinerarioModal"));
jest.mock("../components/trip/DayAgenda", () => mockModulo("DayAgenda"));
jest.mock("../components/trip/DaySuggestionsSection", () => mockModulo("DaySuggestionsSection"));
jest.mock("../screens/AddActivityScreen", () => mockModulo("AddActivityScreen"));
jest.mock("../screens/AddTrasladoScreen", () => mockModulo("AddTrasladoScreen"));
jest.mock("../screens/AddGastoScreen", () => mockModulo("AddGastoScreen"));
jest.mock("../screens/CreateVotationScreen", () => mockModulo("CreateVotationScreen"));
jest.mock("../screens/DocumentsScreen", () => mockModulo("DocumentsScreen"));
jest.mock("../screens/EditDocumentScreen", () => mockModulo("EditDocumentScreen"));
jest.mock("../screens/InformationScreen", () => mockModulo("InformationScreen"));
jest.mock("../screens/CreateChecklistScreen", () => mockModulo("CreateChecklistScreen"));
jest.mock("../screens/ActivitySuggestionsScreen", () => mockModulo("ActivitySuggestionsScreen"));
jest.mock("../screens/CompleteFreeDaysScreen", () => mockModulo("CompleteFreeDaysScreen"));

class SocketFalso {
  static OPEN = 1;
  static instancias = [];

  constructor(url) {
    this.url = url;
    this.readyState = 1;
    this.send = jest.fn();
    this.close = jest.fn();
    SocketFalso.instancias.push(this);
  }
}

const socketOriginal = Object.getOwnPropertyDescriptor(global, "WebSocket");

const navigation = {
  goBack: jest.fn(),
  navigate: jest.fn(),
  reset: jest.fn(),
  setParams: jest.fn(),
};

const viaje = {
  id: 5,
  title: "Viaje a Mendoza",
  status: "activo",
  hasLeft: false,
  currency: "ARS",
  startDate: "2099-12-01",
  endDate: "2099-12-02",
  admin: { id: 1, nombreCompleto: "Juan Pérez" },
  participants: [
    { id: 1, nombreCompleto: "Juan Pérez", role: "administrador", status: "aceptado" },
    { id: 2, nombreCompleto: "Ana Gómez", role: "participante", status: "aceptado" },
  ],
  cronograma: [
    {
      id: 11,
      indiceDia: 1,
      fecha: "2099-12-01",
      actividades: [
        { idActividad: 100, nombre: "Desayuno", horaInicio: "09:00:00", horaFin: "10:00:00" },
      ],
    },
    { id: 12, indiceDia: 2, fecha: "2099-12-02", actividades: [] },
  ],
};

const liquidacion = {
  Moneda: "ARS",
  TotalGastosViaje: 1000,
  GastoUsuario: 500,
  ResumenParticipantes: [
    { IdUsuario: 1, IdParticipanteViaje: 10, BalancePendiente: -200 },
    { IdUsuario: 2, IdParticipanteViaje: 20, BalancePendiente: 200 },
  ],
  Transferencias: [
    {
      IdTransferencia: 7,
      IdParticipanteDeudor: 10,
      IdParticipanteAcreedor: 20,
      Estado: "pendiente",
      Monto: "200",
    },
    {
      IdTransferencia: 8,
      IdParticipanteDeudor: 20,
      IdParticipanteAcreedor: 10,
      Estado: "informada",
      Monto: "50",
    },
  ],
};

const gasto = { IdGasto: 3, Nombre: "Cena" };
const documento = {
  IdDocumento: 9,
  IdViaje: 5,
  IdCategoriaDocumento: 1,
  NombreArchivo: "pasaje.pdf",
  UrlArchivo: "https://storage.test/pasaje.pdf",
};
const tarea = { IdChecklist: 5, Nombre: "Comprar pasajes", Completada: false };
const votacion = {
  IdVotacion: 8,
  Titulo: "¿Qué hacemos?",
  Tipo: "opcion_unica",
  Estado: "abierta",
  YaVoto: false,
  IdCreador: 1,
  FechaCierre: "2099-11-30T12:00:00Z",
  Propuestas: [
    { IdPropuesta: 1, Texto: "Museo" },
    { IdPropuesta: 2, Texto: "Parque" },
  ],
};

const errorCon = (mensaje, datos = {}) => Object.assign(new Error(mensaje), datos);
const aviso = (titulo) => appAlert.mock.calls.filter(([texto]) => texto === titulo).at(-1);

async function ejecutar(accion) {
  let resultado;
  await act(async () => {
    resultado = await accion();
  });
  return resultado;
}

async function tocar(titulo, boton) {
  const opcion = aviso(titulo)[2].find(({ text }) => text === boton);
  await ejecutar(() => opcion.onPress());
}

async function abrir(tab = "resumen", params = {}) {
  const utils = await render(
    <TripDetailScreen
      navigation={navigation}
      route={{ params: { trip: viaje, initialTab: tab, ...params } }}
    />
  );
  await waitFor(() => expect(SocketFalso.instancias).toHaveLength(1));
  return utils;
}

async function recibir(mensaje) {
  await ejecutar(() =>
    SocketFalso.instancias[0].onmessage({
      data: typeof mensaje === "string" ? mensaje : JSON.stringify(mensaje),
    })
  );
}

const mensajesEnviados = () =>
  SocketFalso.instancias[0].send.mock.calls.map(([mensaje]) => JSON.parse(mensaje));

beforeEach(() => {
  jest.clearAllMocks();
  Object.keys(mockProps).forEach((nombre) => delete mockProps[nombre]);
  mockVista = "timeline";
  SocketFalso.instancias = [];
  Object.defineProperty(global, "WebSocket", {
    configurable: true,
    writable: true,
    value: SocketFalso,
  });

  Object.values(api)
    .filter((valor) => jest.isMockFunction(valor))
    .forEach((funcion) => {
      funcion.mockReset();
      funcion.mockResolvedValue(undefined);
    });
  [
    api.getVotaciones,
    api.getTripDocuments,
    api.getDocumentCategories,
    api.getRepositorioItems,
    api.getTripParticipants,
    api.getExpenseCategories,
    api.getSentInvitations,
    api.getTripExpenses,
    api.getActivitySuggestions,
    api.getChecklists,
    api.getChecklistCategories,
    api.getUsers,
  ].forEach((funcion) => funcion.mockResolvedValue([]));
  api.getCurrentUser.mockResolvedValue({ id: 1, nombre: "Juan" });
  api.getTripDetail.mockResolvedValue(viaje);
  api.getTripSettlement.mockResolvedValue(liquidacion);
  api.getItinerarySocketUrl.mockResolvedValue("wss://cyanea.test");
  api.onTripFinishedError.mockImplementation(() => () => {});

  offlineDisponible.mockReturnValue(true);
  guardarItinerarioOffline.mockReturnValue(null);
  listarDocumentosOffline.mockReturnValue([]);
  guardarDocumentoOffline.mockReset();
  guardarDocumentoOffline.mockResolvedValue({});
});

afterAll(() => {
  if (socketOriginal) Object.defineProperty(global, "WebSocket", socketOriginal);
  else delete global.WebSocket;
});

describe("abrir el viaje", () => {
  test("un identificador inválido muestra un mensaje", async () => {
    const utils = await render(
      <TripDetailScreen navigation={navigation} route={{ params: { tripId: "abc" } }} />
    );
    expect(await utils.findByText("No se pudo resolver el viaje.")).toBeTruthy();
    expect(api.getTripDetail).not.toHaveBeenCalled();
  });

  test("carga el viaje usando solo su identificador", async () => {
    const utils = await abrir("resumen", { trip: undefined, tripId: "5" });
    expect(await utils.findByText("Viaje a Mendoza")).toBeTruthy();
    expect(api.getTripDetail).toHaveBeenCalledWith(5);
    expect(navigation.setParams).not.toHaveBeenCalled();
  });

  test("deja solo el identificador en la navegación", async () => {
    await abrir();
    expect(navigation.setParams).toHaveBeenCalledWith({ trip: undefined, tripId: 5 });
  });

  test("muestra el error del servidor", async () => {
    api.getTripDetail.mockRejectedValue(errorCon("Sin permisos"));
    const utils = await abrir();
    expect(await utils.findByText("Sin permisos")).toBeTruthy();
  });

  test("no abre la conexión en vivo si se salió de la pantalla", async () => {
    let resolver;
    api.getItinerarySocketUrl.mockReturnValue(
      new Promise((resolve) => {
        resolver = resolve;
      })
    );
    const utils = await render(
      <TripDetailScreen navigation={navigation} route={{ params: { trip: viaje } }} />
    );
    await utils.unmount();
    resolver("wss://cyanea.test");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(SocketFalso.instancias).toHaveLength(0);
  });

  test.each([
    ["Noches", "DayAgenda"],
    ["Viajeros", "GroupMemberList"],
    ["Ver gastos", "ExpenseList"],
    ["Documentos", "DocumentsByCategory"],
  ])("el acceso %s abre su sección", async (texto, componente) => {
    const utils = await abrir();
    await fireEvent.press(utils.getByText(texto));
    await waitFor(() => expect(mockProps[componente]).toBeDefined());
  });

  test("un viaje finalizado permite ir a saldar gastos", async () => {
    const finalizado = {
      ...viaje,
      status: "finalizado",
      startDate: "2020-01-01",
      endDate: "2020-01-02",
    };
    api.getTripDetail.mockResolvedValue(finalizado);
    const utils = await abrir("resumen", { trip: finalizado });
    await fireEvent.press(await utils.findByText("Ir a Gastos"));
    await waitFor(() => expect(mockProps.SettlementTransfers).toBeDefined());
  });
});

describe("eliminar el viaje", () => {
  async function confirmarBaja() {
    const utils = await abrir();
    await fireEvent.press(utils.getByTestId("icono-ellipsis-vertical"));
    await fireEvent.press(await utils.findByText("Eliminar viaje"));
    await fireEvent.press(await utils.findByText("Eliminar"));
    expect(api.deleteTrip).toHaveBeenCalledWith(5);
  }

  test("el administrador lo elimina y vuelve al inicio", async () => {
    await confirmarBaja();
    expect(navigation.reset).toHaveBeenCalledWith({ index: 0, routes: [{ name: "Tabs" }] });
    await waitFor(() => expect(aviso("Viaje dado de baja")).toBeDefined());
  });

  test("avisa si no se pudo eliminar", async () => {
    api.deleteTrip.mockRejectedValue(errorCon("Tiene pagos pendientes"));
    await confirmarBaja();
    await waitFor(() => expect(aviso("Error")?.[1]).toBe("Tiene pagos pendientes"));
    expect(navigation.reset).not.toHaveBeenCalled();
  });

  test("un participante no puede gestionarlo", async () => {
    api.getCurrentUser.mockResolvedValue({ id: 2 });
    const utils = await abrir();
    await fireEvent.press(utils.getByTestId("icono-ellipsis-vertical"));
    expect(aviso("Acceso denegado")).toBeDefined();
  });
});

describe("gastos", () => {
  test("resume los saldos y las transferencias del usuario", async () => {
    await abrir("gastos");
    await waitFor(() => expect(mockProps.ExpenseSummaryCard.totalSpent).toBe(1000));
    expect(mockProps.ExpenseSummaryCard).toMatchObject({ mySaldo: -200, pendingTotal: 200 });
    expect(mockProps.SegmentedControl.options[2].badge).toBe(2);
  });

  test("abre la carga de un gasto y actualiza al guardarlo", async () => {
    await abrir("gastos");
    await ejecutar(() => mockProps.ExpenseSummaryCard.onAddExpense());
    expect(mockProps.AddGastoScreen.visible).toBe(true);

    api.getTripExpenses.mockResolvedValue([gasto]);
    await ejecutar(() => mockProps.AddGastoScreen.onGastoCreado());
    await waitFor(() => expect(mockProps.ExpenseList.expenses).toEqual([gasto]));

    await ejecutar(() => mockProps.AddGastoScreen.onClose());
    expect(mockProps.AddGastoScreen.visible).toBe(false);
  });

  test("elimina un gasto sin comprobante después de confirmar", async () => {
    await abrir("gastos");
    await ejecutar(() => mockProps.ExpenseList.onDeleteExpense(gasto));
    expect(api.deleteExpense).not.toHaveBeenCalled();
    await tocar("Eliminar gasto", "Confirmar");
    expect(api.deleteExpense).toHaveBeenCalledWith(3, { eliminarComprobante: false });
    expect(aviso("Gasto eliminado")[1]).toBe("El gasto se eliminó correctamente.");
  });

  test.each([
    [
      "Eliminar ambos",
      true,
      { ComprobanteEliminado: true },
      "Gasto y comprobante eliminados",
      "Se eliminaron el gasto y su comprobante",
    ],
    [
      "Eliminar ambos",
      true,
      { MotivoComprobanteConservado: "NO_ES_DUENO" },
      "Gasto eliminado",
      "fue subido por otro usuario",
    ],
    [
      "Conservar comprobante",
      false,
      { MotivoComprobanteConservado: "VIAJE_FINALIZADO" },
      "Gasto eliminado",
      "el viaje ya finalizó",
    ],
  ])(
    "%s elimina el gasto e informa qué pasó con el archivo",
    async (boton, eliminarComprobante, respuesta, titulo, mensaje) => {
      api.deleteExpense.mockResolvedValue(respuesta);
      const utils = await abrir("gastos");
      await ejecutar(() =>
        mockProps.ExpenseList.onDeleteExpense({ ...gasto, IdDocumentoComprobante: 9 })
      );
      await fireEvent.press(await utils.findByText(boton));
      expect(api.deleteExpense).toHaveBeenCalledWith(3, { eliminarComprobante });
      await waitFor(() => expect(aviso(titulo)?.[1]).toContain(mensaje));
    }
  );

  test("avisa si no se pudo eliminar un gasto", async () => {
    api.deleteExpense.mockRejectedValue(errorCon("Ya fue saldado"));
    await abrir("gastos");
    await ejecutar(() => mockProps.ExpenseList.onDeleteExpense(gasto));
    await tocar("Eliminar gasto", "Confirmar");
    expect(aviso("No se pudo eliminar")[1]).toBe("Ya fue saldado");
  });

  test("permite reintentar si falla el detalle", async () => {
    api.getExpenseDetail.mockRejectedValueOnce(errorCon("Sin servicio"));
    await abrir("gastos");
    await ejecutar(() => mockProps.ExpenseList.onOpenExpense(gasto));
    await waitFor(() => expect(mockProps.ExpenseDetailModal.error).toBe("Sin servicio"));

    api.getExpenseDetail.mockResolvedValue(gasto);
    await ejecutar(() => mockProps.ExpenseDetailModal.onRetry());
    await waitFor(() => expect(mockProps.ExpenseDetailModal.gasto).toEqual(gasto));
  });

  test("elimina un gasto desde su detalle", async () => {
    api.getExpenseDetail.mockResolvedValue(gasto);
    await abrir("gastos");
    await ejecutar(() => mockProps.ExpenseList.onOpenExpense(gasto));
    await waitFor(() => expect(mockProps.ExpenseDetailModal.gasto).toEqual(gasto));
    await ejecutar(() => mockProps.ExpenseDetailModal.onDelete(gasto));
    expect(mockProps.ExpenseDetailModal.visible).toBe(false);
    await tocar("Eliminar gasto", "Confirmar");
    expect(api.deleteExpense).toHaveBeenCalledWith(3, { eliminarComprobante: false });
  });

  test("abre un gasto que se puede editar", async () => {
    const detalle = { ...gasto, PuedeEditar: true };
    api.getExpenseDetail.mockResolvedValue(detalle);
    await abrir("gastos");
    await ejecutar(() => mockProps.ExpenseList.onEditExpense(gasto));
    expect(mockProps.AddGastoScreen).toMatchObject({ visible: true, gastoAEditar: detalle });
  });

  test("explica por qué no se puede editar un gasto", async () => {
    await abrir("gastos");
    await ejecutar(() =>
      mockProps.ExpenseList.onEditExpense({
        ...gasto,
        PuedeEditar: false,
        MotivoNoEditable: "Ya fue saldado",
      })
    );
    expect(aviso("No podés editar este gasto")[1]).toBe("Ya fue saldado");
    expect(mockProps.AddGastoScreen.visible).toBe(false);
  });

  test("avisa si no pudo abrir un gasto para editar", async () => {
    api.getExpenseDetail.mockRejectedValue(errorCon("Sin servicio"));
    await abrir("gastos");
    await ejecutar(() => mockProps.ExpenseList.onEditExpense(gasto));
    expect(aviso("No se pudo abrir el gasto")[1]).toBe("Sin servicio");
  });

  test("muestra el detalle del saldo y permite reintentar", async () => {
    api.getMySettlementBalance.mockRejectedValueOnce(errorCon("Sin servicio"));
    await abrir("gastos");
    await ejecutar(() => mockProps.SegmentedControl.onChange("saldos"));
    await waitFor(() => expect(centerInScroll).toHaveBeenCalled());

    await ejecutar(() => mockProps.SettlementBalances.onShowBreakdown());
    await waitFor(() => expect(mockProps.MyBalanceBreakdownModal.error).toBe("Sin servicio"));

    api.getMySettlementBalance.mockResolvedValue({ Saldo: -200 });
    await ejecutar(() => mockProps.MyBalanceBreakdownModal.onRetry());
    expect(mockProps.MyBalanceBreakdownModal).toMatchObject({ data: { Saldo: -200 }, error: "" });

    await ejecutar(() => mockProps.MyBalanceBreakdownModal.onClose());
    expect(mockProps.MyBalanceBreakdownModal.visible).toBe(false);
  });

  const transferencias = { notificationTarget: { gastosView: "transferencias" } };

  test("confirma, informa y rechaza transferencias", async () => {
    api.markSettlementTransferPaid.mockResolvedValue(liquidacion);
    api.reportSettlementTransfer.mockResolvedValue(liquidacion);
    api.rejectSettlementTransfer.mockResolvedValue(liquidacion);
    await abrir("gastos", transferencias);

    await ejecutar(() => mockProps.SettlementTransfers.onConfirm(8, true));
    expect(api.markSettlementTransferPaid).toHaveBeenCalledWith(5, 8, true);

    await ejecutar(() => mockProps.SettlementTransfers.onReport(7));
    expect(api.reportSettlementTransfer).toHaveBeenCalledWith(5, 7);

    await ejecutar(() => mockProps.SettlementTransfers.onReject(8));
    expect(api.rejectSettlementTransfer).not.toHaveBeenCalled();
    await tocar("¿No te llegó la transferencia?", "No me llegó");
    expect(api.rejectSettlementTransfer).toHaveBeenCalledWith(5, 8);
  });

  test("muestra el error de una transferencia", async () => {
    api.reportSettlementTransfer.mockRejectedValue(errorCon("Ya fue informada"));
    await abrir("gastos", transferencias);
    await ejecutar(() => mockProps.SettlementTransfers.onReport(7));
    expect(mockProps.ExpenseSummaryCard.error).toBe("Ya fue informada");
    expect(mockProps.SettlementTransfers.updatingTransferId).toBeNull();
  });

  test("recalcula la liquidación", async () => {
    api.rebuildTripSettlement.mockResolvedValue({ ...liquidacion, TotalGastosViaje: 1500 });
    await abrir("gastos");
    await ejecutar(() => mockProps.ExpenseSummaryCard.onRebuild());
    expect(api.rebuildTripSettlement).toHaveBeenCalledWith(5);
    expect(mockProps.ExpenseSummaryCard.totalSpent).toBe(1500);

    api.rebuildTripSettlement.mockRejectedValue(errorCon("Sin servicio"));
    await ejecutar(() => mockProps.ExpenseSummaryCard.onRebuild());
    expect(mockProps.ExpenseSummaryCard.error).toBe("Sin servicio");
  });

  test.each([
    [null, "Descarga completa", "El comprobante se guardó en tu dispositivo."],
    [errorCon("Archivo inexistente"), "Error", "Archivo inexistente"],
  ])("descarga un comprobante e informa el resultado", async (error, titulo, mensaje) => {
    if (error) api.downloadTripDocument.mockRejectedValue(error);
    const utils = await abrir("gastos");
    await ejecutar(() =>
      mockProps.ExpenseList.onViewReceipt({
        ...gasto,
        IdDocumentoComprobante: 9,
        NombreComprobante: "ticket.pdf",
      })
    );
    expect(await utils.findByText(/El visor no soporta archivos PDF/)).toBeTruthy();
    await fireEvent.press(utils.getByTestId("button-Descargar comprobante"));
    expect(api.downloadTripDocument).toHaveBeenCalledWith(5, 9, "ticket.pdf");
    await waitFor(() => expect(aviso(titulo)?.[1]).toBe(mensaje));
  });
});

describe("actualizaciones en vivo", () => {
  test.each([
    ["documento_actualizado", ["getTripDocuments"]],
    ["gasto_actualizado", ["getTripExpenses", "getTripSettlement"]],
    ["gasto_eliminado", ["getTripExpenses", "getTripSettlement"]],
    ["liquidacion_actualizada", ["getTripSettlement"]],
    ["checklist_actualizado", ["getChecklists"]],
    ["votacion_actualizada", ["getVotaciones", "getActivitySuggestions"]],
    ["sugerencias_actualizadas", ["getActivitySuggestions"]],
    ["usuario_anonimizado", ["getRepositorioItems", "getTripDetail"]],
    ["administracion_transferida", ["getTripDetail"]],
    ["actividad_creada", ["getTripDetail"]],
  ])("%s actualiza los datos relacionados", async (tipo, funciones) => {
    await abrir("gastos");
    funciones.forEach((nombre) => api[nombre].mockClear());
    await recibir({ tipo });
    await waitFor(() =>
      funciones.forEach((nombre) => expect(api[nombre]).toHaveBeenCalled())
    );
  });

  test("actualiza o cierra el detalle del gasto abierto", async () => {
    api.getExpenseDetail.mockResolvedValue({ ...gasto, PuedeEditar: true });
    await abrir("gastos");
    await ejecutar(() => mockProps.ExpenseList.onOpenExpense(gasto));
    await waitFor(() => expect(mockProps.ExpenseDetailModal.gasto?.PuedeEditar).toBe(true));

    api.getExpenseDetail.mockResolvedValue({ ...gasto, PuedeEditar: false });
    await recibir({ tipo: "edicion_gasto_iniciada", idGasto: 3 });
    await waitFor(() => expect(mockProps.ExpenseDetailModal.gasto.PuedeEditar).toBe(false));

    await recibir({ tipo: "gasto_eliminado", idGasto: 3 });
    expect(mockProps.ExpenseDetailModal.visible).toBe(false);
  });

  test("informa si se eliminó una ruta", async () => {
    const utils = await abrir("itinerario");
    await recibir({ tipo: "ruta_eliminada" });
    expect(await utils.findByText(/La ruta automática de ese día se eliminó/)).toBeTruthy();
  });

  test("ignora un mensaje que no se puede leer", async () => {
    const consola = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      const utils = await abrir();
      await recibir("{");
      expect(utils.getByText("Viaje a Mendoza")).toBeTruthy();
      expect(consola).toHaveBeenCalledWith(
        "Error procesando mensaje WebSocket:",
        expect.any(SyntaxError)
      );
    } finally {
      consola.mockRestore();
    }
  });

  test("cierra la conexión si ocurre un error", async () => {
    await abrir();
    await ejecutar(() => SocketFalso.instancias[0].onerror());
    expect(SocketFalso.instancias[0].close).toHaveBeenCalled();
  });
});

describe("itinerario", () => {
  async function editar(cambios = {}) {
    const utils = await abrir("itinerario");
    const actividad = { ...mockProps.DayAgenda.actividades[0], ...cambios };
    await ejecutar(() => mockProps.DayAgenda.onEdit(actividad));
    expect(mensajesEnviados()).toContainEqual({ tipo: "iniciar_edicion", idActividad: 100 });
    await recibir({ tipo: "edicion_concedida" });
    return { utils, actividad };
  }

  test("arma los días a partir de las fechas si no hay cronograma", async () => {
    const sinDias = { ...viaje, cronograma: [], endDate: "2099-12-03" };
    api.getTripDetail.mockResolvedValue(sinDias);
    await abrir("itinerario", { trip: sinDias });
    await waitFor(() => expect(mockProps.AddActivityScreen.dias).toHaveLength(3));
    expect(mockProps.AddActivityScreen.dias.map((dia) => dia.fechaRaw)).toEqual([
      "2099-12-01",
      "2099-12-02",
      "2099-12-03",
    ]);
  });

  test("pasa los destinos y las fechas al formulario de actividad", async () => {
    const destinations = [{ id: 1, name: "Mendoza", noches: 1, nochesEnViaje: 0 }];
    api.getTripDetail.mockResolvedValue({ ...viaje, destinations });
    await abrir("itinerario");
    await waitFor(() =>
      expect(mockProps.AddActivityScreen).toMatchObject({
        destinos: destinations,
        fechaInicio: "2099-12-01",
        fechaFin: "2099-12-02",
      })
    );
  });

  test("conserva el vínculo de la actividad con un lugar guardado", async () => {
    const [primerDia, segundoDia] = viaje.cronograma;
    api.getTripDetail.mockResolvedValue({
      ...viaje,
      cronograma: [
        {
          ...primerDia,
          actividades: [{ ...primerDia.actividades[0], idLugarInteresViaje: 40 }],
        },
        segundoDia,
      ],
    });
    await abrir("itinerario");
    await waitFor(() =>
      expect(mockProps.DayAgenda.actividades[0].idLugarInteresViaje).toBe(40)
    );
  });

  test("crea una actividad en el día elegido", async () => {
    api.createActivity.mockResolvedValue({ idActividad: 101 });
    await abrir("itinerario");
    await ejecutar(() => mockProps.DayAgenda.onAdd());
    expect(mockProps.AddActivityScreen).toMatchObject({ visible: true, diaActualId: 11 });
    const resultado = await ejecutar(() =>
      mockProps.AddActivityScreen.onSubmit({ nombre: "Museo" })
    );
    expect(api.createActivity).toHaveBeenCalledWith(5, 11, { nombre: "Museo" }, {});
    expect(resultado).toEqual({ idActividad: 101 });
  });

  test("devuelve la advertencia sin recargar el viaje", async () => {
    api.createActivity.mockResolvedValue({ advertencia: "Está cerrado" });
    await abrir("itinerario");
    await ejecutar(() => mockProps.DayAgenda.onAdd());
    api.getTripDetail.mockClear();
    const resultado = await ejecutar(() =>
      mockProps.AddActivityScreen.onSubmit({ nombre: "Museo" })
    );
    expect(resultado).toEqual({ advertencia: "Está cerrado" });
    expect(api.getTripDetail).not.toHaveBeenCalled();
  });

  test("edita una actividad y libera la edición", async () => {
    const { actividad } = await editar();
    expect(mockProps.AddActivityScreen.activityToEdit).toEqual(actividad);
    await ejecutar(() => mockProps.AddActivityScreen.onSubmit({ id: 100, nombre: "Brunch" }));
    expect(api.updateActivity).toHaveBeenCalledWith(
      5,
      11,
      100,
      { id: 100, nombre: "Brunch" },
      {}
    );
    expect(mensajesEnviados()).toContainEqual({ tipo: "finalizar_edicion", idActividad: 100 });
  });

  test("pide confirmación para cambiar una actividad de día", async () => {
    await editar();
    const datos = { id: 100, nombre: "Brunch", idDiaDestino: 12 };
    api.moveActivity.mockResolvedValueOnce({ requiereConfirmacion: true });
    const resultado = await ejecutar(() => mockProps.AddActivityScreen.onSubmit(datos));
    expect(resultado).toEqual({ requiereConfirmacion: true });
    expect(api.updateActivity).toHaveBeenCalledWith(
      5,
      11,
      100,
      { id: 100, nombre: "Brunch" },
      { ignorarAdvertencia: true }
    );

    await ejecutar(() =>
      mockProps.AddActivityScreen.onSubmit({
        ...datos,
        confirmacionMovimiento: { confirmar: true },
      })
    );
    expect(api.updateActivity).toHaveBeenCalledTimes(1);
    expect(api.moveActivity).toHaveBeenLastCalledWith(5, 11, 100, {
      idDiaDestino: 12,
      confirmar: true,
    });
  });

  test("informa si otra persona está editando la actividad", async () => {
    const utils = await abrir("itinerario");
    await recibir({ tipo: "edicion_rechazada", mensaje: "Ana está editando" });
    expect(await utils.findByText("Ana está editando")).toBeTruthy();
    await fireEvent.press(utils.getByText("Entendido"));
    await waitFor(() => expect(utils.queryByText("Ana está editando")).toBeNull());
  });

  test("elimina una actividad después de confirmar", async () => {
    await abrir("itinerario");
    await ejecutar(() => mockProps.DayAgenda.onDelete(mockProps.DayAgenda.actividades[0]));
    expect(api.deleteActivity).not.toHaveBeenCalled();
    await tocar("¿Eliminar actividad?", "Eliminar");
    expect(api.deleteActivity).toHaveBeenCalledWith(5, 11, 100, {
      confirmarEliminarTareas: false,
    });
    expect(aviso("Éxito")[1]).toBe('"Desayuno" se eliminó correctamente.');
  });

  test("vuelve a confirmar si aparecieron tareas pendientes", async () => {
    api.deleteActivity.mockRejectedValueOnce(
      errorCon("Hay tareas", {
        detalle: { codigo: "confirmar_tareas_entradas", tareas: [{ id: 1 }] },
      })
    );
    await abrir("itinerario");
    await ejecutar(() => mockProps.DayAgenda.onDelete(mockProps.DayAgenda.actividades[0]));
    await tocar("¿Eliminar actividad?", "Eliminar");
    await tocar("¿Eliminar actividad?", "Eliminar");
    expect(api.deleteActivity).toHaveBeenLastCalledWith(5, 11, 100, {
      confirmarEliminarTareas: true,
    });
  });

  test("edita, elimina y cambia el recorrido de un traslado", async () => {
    api.updateTransfer.mockResolvedValue({ guardado: true });
    await editar({ traslado: { tipo: "ida" } });
    expect(mockProps.AddTrasladoScreen.visible).toBe(true);

    await ejecutar(() => mockProps.AddTrasladoScreen.onSubmit({ medio: "avion" }));
    expect(api.updateTransfer).toHaveBeenCalledWith(5, 100, { medio: "avion" });

    await ejecutar(() => mockProps.AddTrasladoScreen.onEliminar());
    await tocar("¿Eliminar actividad?", "Eliminar");
    expect(api.deleteActivity).toHaveBeenCalledWith(5, 11, 100, {
      confirmarEliminarTareas: false,
    });
    expect(mockProps.AddTrasladoScreen.visible).toBe(false);

    await ejecutar(() => mockProps.AddTrasladoScreen.onCambiarRecorrido());
    expect(navigation.navigate).toHaveBeenCalledWith("EditarViaje", {
      tripId: 5,
      initialTab: "destinations",
    });
  });

  test("genera una ruta e informa las actividades excluidas", async () => {
    api.generateTripRoute.mockResolvedValue({
      message: "Ruta generada.",
      actividadesExcluidas: [{ nombre: "Cena" }],
    });
    const utils = await abrir("itinerario");
    await ejecutar(() => mockProps.DayRouteSection.onCambiarModo("driving"));
    expect(mockProps.DayRouteSection.modoSeleccionado).toBe("driving");
    await ejecutar(() => mockProps.DayRouteSection.onGenerar("driving"));
    expect(api.generateTripRoute).toHaveBeenCalledWith(5, 11, "driving", null);
    expect(
      await utils.findByText(
        "Ruta generada. Quedaron afuera por no tener ubicación cargada: Cena."
      )
    ).toBeTruthy();
  });

  test("muestra el error al generar una ruta", async () => {
    api.generateTripRoute.mockRejectedValue(errorCon("Faltan ubicaciones"));
    const utils = await abrir("itinerario");
    await ejecutar(() => mockProps.DayRouteSection.onGenerar("walking"));
    expect(await utils.findByText("Faltan ubicaciones")).toBeTruthy();
  });

  test("informa si generó la ruta pero no pudo recargar", async () => {
    api.generateTripRoute.mockResolvedValue({ message: "Ruta generada." });
    const utils = await abrir("itinerario");
    api.getTripDetail.mockRejectedValue(errorCon("Sin servicio"));
    await ejecutar(() => mockProps.DayRouteSection.onGenerar("walking"));
    expect(await utils.findByText(/La ruta se generó, pero no pudimos actualizar/)).toBeTruthy();
  });

  const mapa = {
    dayId: 11,
    ruta: { polilineaCodificada: "abc" },
    routeMarkers: [
      { lat: -32, lng: -68 },
      { lat: -34, lng: -70 },
    ],
    actividadesConUbicacion: [
      { lat: -32, lng: -68 },
      { lugarInteres: { lat: -33, lng: -69 } },
      { lat: -34, lng: -70 },
    ],
  };

  test("muestra el mapa y abre el recorrido en Google Maps", async () => {
    jest.spyOn(Linking, "canOpenURL").mockResolvedValue(true);
    const abrirUrl = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
    const utils = await abrir("itinerario");
    await ejecutar(() => mockProps.DayRouteSection.onVerMapa(mapa));
    expect(mockProps.MapCanvas.initialCenter).toEqual({ lat: -33, lng: -69 });
    await fireEvent.press(await utils.findByText("Abrir en Google Maps"));
    await waitFor(() =>
      expect(abrirUrl).toHaveBeenCalledWith(
        "https://www.google.com/maps/dir/?api=1&origin=-32,-68&destination=-34,-70&travelmode=walking&waypoints=-33,-69"
      )
    );
  });

  test.each([
    [
      { ...mapa, actividadesConUbicacion: [] },
      "Aviso",
      "No hay actividades con ubicación para mostrar en Google Maps.",
    ],
    [mapa, "Error", "No se pudo abrir Google Maps en este dispositivo."],
  ])("avisa si no puede abrir Google Maps", async (datos, titulo, mensaje) => {
    jest.spyOn(Linking, "canOpenURL").mockResolvedValue(false);
    const utils = await abrir("itinerario");
    await ejecutar(() => mockProps.DayRouteSection.onVerMapa(datos));
    await fireEvent.press(await utils.findByText("Abrir en Google Maps"));
    await waitFor(() => expect(aviso(titulo)?.[1]).toBe(mensaje));
  });

  test("mueve una actividad desde el calendario después de confirmar", async () => {
    mockVista = "calendario";
    api.moveActivity.mockResolvedValueOnce({
      requiereConfirmacion: true,
      mensaje: "Se superpone con otra actividad",
    });
    await abrir("itinerario");
    const [origen, destino] = mockProps.ItinerarioCalendarView.dias;
    await ejecutar(() =>
      mockProps.ItinerarioCalendarView.onMoveActivity(origen, origen.actividades[0], destino)
    );
    expect(api.moveActivity).toHaveBeenCalledWith(5, 11, 100, { idDiaDestino: 12 });
    await tocar("¿Mover la actividad?", "Mover igual");
    expect(api.moveActivity).toHaveBeenCalledTimes(2);
    expect(aviso("Actividad movida")).toBeDefined();
  });

  test("avisa si no pudo mover una actividad", async () => {
    mockVista = "calendario";
    api.moveActivity.mockRejectedValue(errorCon("El día cambió"));
    await abrir("itinerario");
    const [origen, destino] = mockProps.ItinerarioCalendarView.dias;
    await ejecutar(() =>
      mockProps.ItinerarioCalendarView.onMoveActivity(origen, origen.actividades[0], destino)
    );
    expect(aviso("No se pudo mover la actividad")[1]).toBe("El día cambió");
  });

  test("abre las sugerencias y permite crear una actividad manual", async () => {
    await abrir("itinerario");
    await ejecutar(() => mockProps.TripAssistantButton.onPress());
    expect(mockProps.ActivitySuggestionsScreen).toMatchObject({ visible: true, initialDayId: 11 });
    await ejecutar(() => mockProps.ActivitySuggestionsScreen.onCrearManual(12));
    expect(mockProps.ActivitySuggestionsScreen.visible).toBe(false);
    await waitFor(() => expect(mockProps.AddActivityScreen.diaActualId).toBe(12));
  });

  test("pide sugerencias para un hueco y muestra las del día", async () => {
    const sugerencia = { IdSugerencia: 1, IdDiaCronograma: 11 };
    api.getActivitySuggestions.mockResolvedValue([sugerencia]);
    await abrir("itinerario");
    await waitFor(() =>
      expect(mockProps.DaySuggestionsSection.sugerencias).toEqual([sugerencia])
    );
    await ejecutar(() => mockProps.DayAgenda.onSuggestGap("10:00", "12:00"));
    expect(mockProps.ActivitySuggestionsScreen.initialFranja).toEqual({
      inicio: "10:00",
      fin: "12:00",
    });
  });

  test("ofrece completar días, explorar y exportar", async () => {
    const utils = await abrir("itinerario");
    expect(utils.getByText("Tenés 1 día sin planes")).toBeTruthy();
    await fireEvent.press(utils.getByTestId("completar-dias-libres"));
    expect(mockProps.CompleteFreeDaysScreen.visible).toBe(true);
    await fireEvent.press(utils.getByTestId("explorar-lugares"));
    expect(navigation.navigate).toHaveBeenCalledWith("ExplorePlaces", { tripId: 5 });
    await fireEvent.press(utils.getByTestId("exportar-itinerario"));
    expect(mockProps.ExportarItinerarioModal.visible).toBe(true);
  });
});

describe("documentos e información", () => {
  beforeEach(() => {
    api.getTripDocuments.mockResolvedValue([documento]);
    api.getRepositorioItems.mockResolvedValue([{ IdItemRepositorio: 4, Titulo: "WiFi" }]);
  });

  async function abrirDocs() {
    const utils = await abrir("docs");
    await waitFor(() => expect(mockProps.DocumentsByCategory?.documentos).toHaveLength(1));
    await waitFor(() => expect(mockProps.InformationByCategory?.items).toHaveLength(1));
    return utils;
  }

  test("abre un documento y avisa si falla", async () => {
    const abrirUrl = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
    await abrirDocs();
    await ejecutar(() => mockProps.DocumentsByCategory.onAbrir(documento));
    expect(abrirUrl).toHaveBeenCalledWith(documento.UrlArchivo);
    abrirUrl.mockRejectedValue(new Error("sin visor"));
    await ejecutar(() => mockProps.DocumentsByCategory.onAbrir(documento));
    await waitFor(() =>
      expect(aviso("Error")?.[1]).toBe("No se pudo abrir el documento. Intentá nuevamente.")
    );
  });

  test.each([
    [null, "Descarga completa", "El documento se guardó en tu dispositivo."],
    [errorCon("Archivo inexistente"), "Error", "Archivo inexistente"],
  ])("informa el resultado de una descarga", async (error, titulo, mensaje) => {
    if (error) api.downloadTripDocument.mockRejectedValue(error);
    await abrirDocs();
    await ejecutar(() => mockProps.DocumentsByCategory.onDescargar(documento));
    expect(api.downloadTripDocument).toHaveBeenCalledWith(5, 9, "pasaje.pdf");
    expect(aviso(titulo)[1]).toBe(mensaje);
  });

  test("elimina el documento y su copia en el dispositivo", async () => {
    await abrirDocs();
    await ejecutar(() => mockProps.DocumentsByCategory.onEliminar(documento));
    await tocar("Eliminar documento", "Confirmar");
    expect(api.deleteTripDocument).toHaveBeenCalledWith(5, 9);
    expect(quitarDocumentoOffline).toHaveBeenCalledWith(9);
    expect(mockProps.DocumentsByCategory.documentos).toEqual([]);
    await waitFor(() =>
      expect(aviso("Documento eliminado")?.[1]).toContain("La categoría quedó sin documentos")
    );
  });

  test("conserva el documento si no se pudo eliminar", async () => {
    api.deleteTripDocument.mockRejectedValue(errorCon("Sin permisos"));
    await abrirDocs();
    await ejecutar(() => mockProps.DocumentsByCategory.onEliminar(documento));
    await tocar("Eliminar documento", "Confirmar");
    expect(aviso("No se pudo eliminar")[1]).toBe("Sin permisos");
    expect(mockProps.DocumentsByCategory.documentos).toEqual([documento]);
    expect(quitarDocumentoOffline).not.toHaveBeenCalled();
  });

  test("quita un documento del dispositivo", async () => {
    listarDocumentosOffline.mockReturnValue([{ idDocumento: 9, documento }]);
    await abrirDocs();
    await waitFor(() => expect(mockProps.DocumentsByCategory.idsOffline).toEqual([9]));
    await ejecutar(() => mockProps.DocumentsByCategory.onAlternarOffline(documento));
    expect(quitarDocumentoOffline).toHaveBeenCalledWith(9);
    expect(mockProps.DocumentsByCategory.idsOffline).toEqual([]);
  });

  test("abre un documento para editar", async () => {
    await abrirDocs();
    await ejecutar(() => mockProps.DocumentsByCategory.onEditar(documento));
    expect(mockProps.EditDocumentScreen).toMatchObject({ visible: true, documento });
  });

  test("sube un documento y lo guarda sin conexión", async () => {
    const utils = await abrirDocs();
    await fireEvent.press(utils.getByTestId("button-Subir documentos"));
    expect(mockProps.DocumentsScreen.visible).toBe(true);
    const opciones = { guardarOffline: true, nombreArchivo: "pasaje.pdf" };
    const resultado = await ejecutar(() =>
      mockProps.DocumentsScreen.onDocumentoSubido({}, opciones)
    );
    expect(guardarDocumentoOffline).toHaveBeenCalledWith(documento);
    expect(resultado).toEqual({ offlineGuardado: true });
  });

  test("informa si no pudo guardar sin conexión el documento subido", async () => {
    guardarDocumentoOffline.mockRejectedValue(new Error("Sin espacio"));
    await abrirDocs();
    const opciones = { guardarOffline: true, nombreArchivo: "pasaje.pdf" };
    const conError = await ejecutar(() =>
      mockProps.DocumentsScreen.onDocumentoSubido(documento, opciones)
    );
    expect(conError).toEqual({ offlineGuardado: false, errorOffline: "Sin espacio" });

    api.getTripDocuments.mockResolvedValue([]);
    const inexistente = await ejecutar(() =>
      mockProps.DocumentsScreen.onDocumentoSubido({}, opciones)
    );
    expect(inexistente.offlineGuardado).toBe(false);
  });

  test("copia información al portapapeles", async () => {
    Clipboard.setStringAsync.mockResolvedValueOnce(true);
    await abrirDocs();
    await ejecutar(() => mockProps.InformationByCategory.onCopiar("clave"));
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith("clave");
    expect(aviso("Copiado")).toBeDefined();

    Clipboard.setStringAsync.mockRejectedValueOnce(new Error("sin permiso"));
    await ejecutar(() => mockProps.InformationByCategory.onCopiar("clave"));
    expect(aviso("Error")[1]).toBe("No se pudo copiar el contenido.");
  });

  test("agrega, edita y elimina información", async () => {
    const utils = await abrirDocs();
    await fireEvent.press(utils.getByTestId("button-Agregar información"));
    expect(mockProps.InformationScreen).toMatchObject({ visible: true, item: null });
    await ejecutar(() =>
      mockProps.InformationScreen.onItemGuardado({ IdItemRepositorio: 6, Titulo: "Hotel" })
    );
    expect(mockProps.InformationByCategory.items.map((item) => item.Titulo)).toEqual([
      "Hotel",
      "WiFi",
    ]);

    await ejecutar(() =>
      mockProps.InformationByCategory.onEditar(mockProps.InformationByCategory.items[1])
    );
    await ejecutar(() =>
      mockProps.InformationScreen.onItemGuardado({ IdItemRepositorio: 4, Titulo: "WiFi nuevo" })
    );
    expect(mockProps.InformationByCategory.items[1].Titulo).toBe("WiFi nuevo");

    await ejecutar(() =>
      mockProps.InformationByCategory.onEliminar(mockProps.InformationByCategory.items[1])
    );
    await tocar("Eliminar información", "Confirmar");
    expect(api.deleteRepositorioItem).toHaveBeenCalledWith(5, 4);
    expect(mockProps.InformationByCategory.items).toHaveLength(1);
  });
});

describe("checklist", () => {
  beforeEach(() => api.getChecklists.mockResolvedValue([tarea]));

  async function abrirChecklist() {
    const utils = await abrir("checklist");
    await waitFor(() => expect(mockProps.ChecklistsByCategory?.checklists).toHaveLength(1));
    return utils;
  }

  test("completa una tarea y actualiza el progreso", async () => {
    api.toggleChecklistCompletada.mockResolvedValue({ item: { ...tarea, Completada: true } });
    const utils = await abrirChecklist();
    await ejecutar(() => mockProps.ChecklistsByCategory.onToggle(tarea));
    expect(api.toggleChecklistCompletada).toHaveBeenCalledWith(5, 5, true);
    expect(utils.getByText("1 de 1 tareas completadas")).toBeTruthy();
    expect(ofrecerSubirDocumentoTarea).toHaveBeenCalled();
  });

  test.each([
    [403, "No podés marcar esta tarea"],
    [500, "Error de conexión"],
  ])("restaura la tarea si falla con %s", async (status, titulo) => {
    api.toggleChecklistCompletada.mockRejectedValue(errorCon("No disponible", { status }));
    await abrirChecklist();
    await ejecutar(() => mockProps.ChecklistsByCategory.onToggle(tarea));
    await waitFor(() =>
      expect(mockProps.ChecklistsByCategory.checklists[0].Completada).toBe(false)
    );
    expect(aviso(titulo)[1]).toBe("No disponible");
  });

  test("no cambia una tarea que el usuario no puede completar", async () => {
    await abrirChecklist();
    await ejecutar(() =>
      mockProps.ChecklistsByCategory.onToggle({ ...tarea, PuedeCompletar: false })
    );
    expect(api.toggleChecklistCompletada).not.toHaveBeenCalled();
  });

  test("agrega, edita y elimina tareas", async () => {
    const utils = await abrirChecklist();
    await fireEvent.press(utils.getByText("+ Agregar"));
    expect(mockProps.CreateChecklistScreen.visible).toBe(true);
    const nueva = { IdChecklist: 6, Nombre: "Reservar hotel", Completada: false };
    await ejecutar(() => mockProps.CreateChecklistScreen.onChecklistGuardado(nueva, false));
    expect(mockProps.ChecklistsByCategory.checklists).toHaveLength(2);

    await ejecutar(() => mockProps.ChecklistsByCategory.onEditar(nueva));
    expect(mockProps.CreateChecklistScreen.checklistToEdit).toEqual(nueva);
    const editada = { ...nueva, Nombre: "Reservar hostel" };
    await ejecutar(() => mockProps.CreateChecklistScreen.onChecklistGuardado(editada, true));
    expect(mockProps.ChecklistsByCategory.checklists).toContainEqual(editada);

    await ejecutar(() => mockProps.ChecklistsByCategory.onEliminar(editada));
    await tocar("Eliminar checklist", "Confirmar");
    expect(api.deleteChecklist).toHaveBeenCalledWith(5, 6);
    expect(mockProps.ChecklistsByCategory.checklists).toEqual([tarea]);
  });
});

describe("votaciones", () => {
  test("no registra un voto sin opciones", async () => {
    api.getVotaciones.mockResolvedValue([votacion]);
    const utils = await abrir("votar");
    await fireEvent.press(await utils.findByTestId("button-Confirmar voto"));
    expect(aviso("Atención")[1]).toBe("Por favor, seleccioná al menos una opción.");
    expect(api.emitirVoto).not.toHaveBeenCalled();
  });

  test.each([
    ["opcion_unica", [1]],
    ["opcion_multiple", [2]],
  ])("registra las opciones elegidas en %s", async (Tipo, esperadas) => {
    api.getVotaciones.mockResolvedValue([{ ...votacion, Tipo }]);
    api.getProgresoVotacion.mockResolvedValue({ MisPropuestas: esperadas });
    const utils = await abrir("votar");
    await fireEvent.press(await utils.findByText("Museo"));
    await fireEvent.press(utils.getByText("Parque"));
    await fireEvent.press(utils.getByText("Museo"));
    await fireEvent.press(utils.getByTestId("button-Confirmar voto"));
    expect(api.emitirVoto).toHaveBeenCalledWith(8, esperadas);
    await waitFor(() => expect(mockProps.ResultadosVotacion).toBeDefined());
  });

  test("avisa si no pudo registrar el voto", async () => {
    api.getVotaciones.mockResolvedValue([votacion]);
    api.emitirVoto.mockRejectedValue(errorCon("La votación cerró"));
    const utils = await abrir("votar");
    await fireEvent.press(await utils.findByText("Museo"));
    await fireEvent.press(utils.getByTestId("button-Confirmar voto"));
    await waitFor(() => expect(aviso("No se pudo votar")?.[1]).toBe("La votación cerró"));
  });

  async function abrirVotada(cambios = {}) {
    api.getVotaciones.mockResolvedValue([{ ...votacion, YaVoto: true, ...cambios }]);
    api.getProgresoVotacion.mockResolvedValue({ MisPropuestas: [1] });
    const utils = await abrir("votar");
    await waitFor(() => expect(mockProps.ResultadosVotacion).toBeDefined());
    return utils;
  }

  test.each([
    ["opcion_unica", [2]],
    ["opcion_multiple", [1, 2]],
  ])("cambia un voto de %s", async (Tipo, esperadas) => {
    await abrirVotada({ Tipo });
    await ejecutar(() => mockProps.ResultadosVotacion.onElegirOpcion(2));
    expect(api.modificarVoto).toHaveBeenCalledWith(8, esperadas);
  });

  test("no permite quitar la única opción elegida", async () => {
    await abrirVotada({ Tipo: "opcion_multiple" });
    await ejecutar(() => mockProps.ResultadosVotacion.onElegirOpcion(1));
    expect(aviso("Atención")[1]).toBe("Tenés que dejar al menos una opción elegida.");
    expect(api.modificarVoto).not.toHaveBeenCalled();
  });

  test.each([
    [409, "La votación cerró"],
    [500, "No se pudo cambiar el voto"],
  ])("informa si falla el cambio de voto con %s", async (status, titulo) => {
    api.modificarVoto.mockRejectedValue(errorCon("No disponible", { status }));
    await abrirVotada();
    await ejecutar(() => mockProps.ResultadosVotacion.onElegirOpcion(2));
    expect(aviso(titulo)[1]).toBe("No disponible");
  });

  test.each([
    [0, "Todavía no hay votaciones para este viaje. ¡Creá la primera!"],
    [2, "🚫 Esta votación fue cancelada por su creador."],
  ])("cancela una votación con %s votos", async (TotalVotos, mensaje) => {
    api.getVotaciones.mockResolvedValue([votacion]);
    api.cancelarVotacion.mockResolvedValue({ Estado: "cancelada" });
    api.getResultadosVotacion.mockResolvedValue({ TotalVotos });
    const utils = await abrir("votar");
    await fireEvent.press(await utils.findByText("Cancelar votación"));
    await tocar("Cancelar votación", "Confirmar");
    expect(api.cancelarVotacion).toHaveBeenCalledWith(8);
    expect(await utils.findByText(mensaje)).toBeTruthy();
  });

  async function elegirGanadora() {
    api.getVotaciones.mockResolvedValue([{ ...votacion, Estado: "cerrada" }]);
    api.getResultadosVotacion.mockResolvedValue({ TotalVotos: 2 });
    await abrir("votar");
    await waitFor(() => expect(mockProps.ResultadosVotacion).toBeDefined());
    await ejecutar(() =>
      mockProps.ResultadosVotacion.onElegirGanadora(votacion.Propuestas[0])
    );
    await tocar("Elegir ganadora", "Confirmar");
    expect(api.resolverEmpateVotacion).toHaveBeenCalledWith(8, 1);
  }

  test("el creador resuelve un empate", async () => {
    await elegirGanadora();
    expect(aviso("¡Listo!")[1]).toBe("La actividad elegida se agregó al itinerario.");
  });

  test("informa si no pudo resolver el empate", async () => {
    api.resolverEmpateVotacion.mockRejectedValue(errorCon("Ya fue resuelta", { status: 409 }));
    await elegirGanadora();
    expect(aviso("No se pudo elegir la ganadora")[1]).toBe("Ya fue resuelta");
  });

  test("agrega una votación nueva", async () => {
    const utils = await abrir("votar");
    await fireEvent.press(await utils.findByText("Crear votación"));
    expect(mockProps.CreateVotationScreen.visible).toBe(true);
    await ejecutar(() => mockProps.CreateVotationScreen.onVotacionCreada(votacion));
    expect(utils.getByText("¿Qué hacemos?")).toBeTruthy();
  });

  test("muestra el error al cargar las votaciones", async () => {
    api.getVotaciones.mockRejectedValue(errorCon("Sin servicio"));
    const utils = await abrir("votar");
    expect(await utils.findByText("Sin servicio")).toBeTruthy();
  });
});

describe("grupo", () => {
  async function buscar(texto) {
    const utils = await abrir("grupo");
    await fireEvent.press(await utils.findByTestId("group-invite-toggle"));
    await ejecutar(() => mockProps.ParticipantSearch.onSearchChange(texto));
    return utils;
  }

  test("invita a un usuario registrado", async () => {
    const usuario = { id: 3, email: "nuevo@test.com" };
    api.getUsers.mockResolvedValue([usuario]);
    await buscar("nuevo");
    await waitFor(() => expect(mockProps.ParticipantSearch.suggestions).toEqual([usuario]));
    await ejecutar(() => mockProps.ParticipantSearch.onSelectUser(usuario));
    await waitFor(() => expect(api.addTripParticipant).toHaveBeenCalledWith(5, { userId: 3 }));
  });

  test("invita a una persona por correo", async () => {
    await buscar("Nueva@Mail.com");
    await waitFor(() => expect(mockProps.ParticipantSearch.canInviteExternal).toBe(true));
    await ejecutar(() => mockProps.ParticipantSearch.onInviteExternal());
    expect(api.addTripParticipant).toHaveBeenCalledWith(5, { email: "nueva@mail.com" });
    await waitFor(() => expect(aviso("Invitación enviada")).toBeDefined());
  });

  test("muestra el error de una invitación", async () => {
    api.addTripParticipant.mockRejectedValue(errorCon("Ya fue invitado"));
    await buscar("nuevo");
    await ejecutar(() => mockProps.ParticipantSearch.onSelectUser({ id: 3 }));
    await waitFor(() =>
      expect(mockProps.ParticipantSearch.message).toBe("Ya fue invitado")
    );
  });

  async function abrirMiembros() {
    const utils = await abrir("grupo");
    await waitFor(() => expect(mockProps.GroupMemberList?.canManage).toBe(true));
    return { utils, ana: mockProps.GroupMemberList.members.find(({ id }) => id === 2) };
  }

  test("expulsa a un participante y advierte su saldo", async () => {
    const { ana } = await abrirMiembros();
    await ejecutar(() => mockProps.GroupMemberList.onRemove(ana));
    expect(aviso("Expulsar participante")[1]).toContain("saldo pendiente");
    await tocar("Expulsar participante", "Expulsar del viaje");
    expect(api.removeTripParticipant).toHaveBeenCalledWith(5, 2);
    await waitFor(() => expect(aviso("Participante expulsado")).toBeDefined());
  });

  test.each([
    ["Transferir organización", true],
    ["Cancelar", false],
  ])("responde %s al transferir la organización", async (boton, transfiere) => {
    api.transferTripAdministration.mockResolvedValue({ message: "Listo" });
    const { ana } = await abrirMiembros();
    let transferencia;
    await act(async () => {
      transferencia = mockProps.GroupMemberList.onTransferAdministration(ana);
    });
    await tocar("¿Transferir la organización a Ana Gómez?", boton);
    await ejecutar(() => transferencia);
    if (transfiere) {
      expect(api.transferTripAdministration).toHaveBeenCalledWith(5, 2);
      expect(aviso("Administración transferida")[1]).toBe("Listo");
    } else {
      expect(api.transferTripAdministration).not.toHaveBeenCalled();
    }
  });

  async function abrirInvitaciones() {
    await abrirMiembros();
    await ejecutar(() => mockProps.SegmentedControl.onChange("invitaciones"));
    expect(mockProps.SentInvitationsList).toBeDefined();
  }

  test("cancela invitaciones por correo y a usuarios", async () => {
    await abrirInvitaciones();
    await ejecutar(() =>
      mockProps.SentInvitationsList.onCancel({ tipo: "correo", email: "nueva@mail.com" })
    );
    await tocar("Cancelar invitación", "Confirmar");
    expect(api.removeTripExternalInvitation).toHaveBeenCalledWith(5, "nueva@mail.com");

    await ejecutar(() =>
      mockProps.SentInvitationsList.onCancel({
        tipo: "usuario",
        userId: 3,
        nombreUsuario: "nuevo",
      })
    );
    await tocar("Cancelar invitación", "Confirmar");
    expect(api.cancelSentInvitation).toHaveBeenCalledWith(5, 3);
  });

  test("reenvía una invitación e informa si falla", async () => {
    const invitacion = { tipo: "usuario", userId: 3, nombreUsuario: "nuevo" };
    await abrirInvitaciones();
    await ejecutar(() => mockProps.SentInvitationsList.onResend(invitacion));
    await tocar("Volver a invitar", "Confirmar");
    expect(api.addTripParticipant).toHaveBeenCalledWith(5, { userId: 3 });
    expect(aviso("Invitación reenviada")).toBeDefined();

    api.addTripParticipant.mockRejectedValue(errorCon("Ya forma parte"));
    await ejecutar(() => mockProps.SentInvitationsList.onResend(invitacion));
    await tocar("Volver a invitar", "Confirmar");
    expect(aviso("No se pudo reenviar")[1]).toBe("Ya forma parte");
  });

  test.each([
    [null, "¡Listo!", "Has abandonado el viaje correctamente."],
    [errorCon("Tenés deudas"), "No se pudo abandonar el viaje", "Tenés deudas"],
  ])("un participante abandona el viaje", async (error, titulo, mensaje) => {
    api.getCurrentUser.mockResolvedValue({ id: 2 });
    if (error) api.leaveTrip.mockRejectedValue(error);
    const utils = await abrir("grupo");
    await fireEvent.press(await utils.findByText("Abandonar viaje"));
    await tocar("Abandonar viaje", "Confirmar");
    expect(api.leaveTrip).toHaveBeenCalledWith(5, {
      confirmar: true,
      nuevoAdministradorId: null,
    });
    expect(aviso(titulo)[1]).toBe(mensaje);
  });

  test("el administrador debe elegir un reemplazo antes de salir", async () => {
    const { utils } = await abrirMiembros();
    await fireEvent.press(utils.getByText("Abandonar viaje"));
    await fireEvent.press(await utils.findByText("Confirmar salida"));
    expect(aviso("Atención")[1]).toContain("Debés seleccionar un nuevo administrador");
    expect(api.leaveTrip).not.toHaveBeenCalled();

    await fireEvent.press(utils.getByTestId("admin-candidate-2"));
    await fireEvent.press(utils.getByText("Confirmar salida"));
    expect(api.leaveTrip).toHaveBeenCalledWith(5, {
      confirmar: true,
      nuevoAdministradorId: 2,
    });
  });
});