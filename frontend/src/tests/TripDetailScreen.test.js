import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { Alert, Platform } from "react-native";

import TripDetailScreen from "../screens/TripDetailScreen";
import ChecklistsByCategory from "../components/trip/ChecklistsByCategory";
import { centerInScroll } from "../utils/scrollHelpers";
import { abrirPdfOffline } from "../utils/abrirPdfOffline";
import { activarTecladoUnificado } from "./helpers/tecladoWeb";
import {
  getActivitySuggestions,
  getChecklistCategories,
  getChecklists,
  getCurrentUser,
  getExpenseCategories,
  getItinerarySocketUrl,
  getRepositorioItems,
  getSentInvitations,
  getTripDetail,
  getTripDocuments,
  getTripExpenses,
  getTripParticipants,
  getTripSettlement,
  getVotaciones,
  onTripFinishedError,
  hideTransfer,
} from "../services/api";
import {
  guardarDocumentoOffline,
  guardarItinerarioOffline,
  listarDocumentosOffline,
  obtenerItinerarioOffline,
  offlineDisponible,
} from "../database/offlineViajes";

let mockNetInfoListener = null;

jest.mock("@react-native-community/netinfo", () => {
  const fetch = jest.fn(() => Promise.resolve({ isConnected: false, isInternetReachable: false }));
  const addEventListener = jest.fn((listener) => {
    mockNetInfoListener = listener;
    return jest.fn();
  });
  return { __esModule: true, default: { fetch, addEventListener }, fetch, addEventListener };
});

jest.mock("react-native-maps", () => {
  const React = require("react");
  const { View } = require("react-native");
  class MockMapView extends React.Component {
    render() {
      return <View>{this.props.children}</View>;
    }
  }
  return {
    __esModule: true,
    default: MockMapView,
    Marker: (props) => <View {...props} />,
    Polyline: (props) => <View {...props} />,
    PROVIDER_GOOGLE: "google",
  };
});

jest.mock("@react-navigation/native", () => {
  const actualNav = jest.requireActual("@react-navigation/native");
  return {
    ...actualNav,
    useFocusEffect: (callback) => {
      const { useEffect } = require("react");
      useEffect(callback, []);
    },
  };
});

jest.mock("../services/api", () => ({
  getCurrentUser: jest.fn(),
  getTripDetail: jest.fn(),
  getVotaciones: jest.fn(),
  getTripDocuments: jest.fn(),
  getRepositorioItems: jest.fn(),
  getTripSettlement: jest.fn(),
  getTripParticipants: jest.fn(),
  getExpenseCategories: jest.fn(),
  getSentInvitations: jest.fn(),
  getTripExpenses: jest.fn(),
  onTripFinishedError: jest.fn(),
  getItinerarySocketUrl: jest.fn(),
  getActivitySuggestions: jest.fn(),
  getChecklists: jest.fn(),
  getChecklistCategories: jest.fn(),
  createTransfer: jest.fn(),
  updateTransfer: jest.fn(),
  hideTransfer: jest.fn(),
}));

// Se espía a quién se lleva a la vista al enfocar un buscador.
jest.mock("../utils/scrollHelpers", () => ({ centerInScroll: jest.fn() }));

jest.mock("../utils/abrirPdfOffline", () => ({ abrirPdfOffline: jest.fn() }));

// El componente real, envuelto para poder ver qué props le pasa la pantalla.
jest.mock("../components/trip/ChecklistsByCategory", () => {
  const actual = jest.requireActual("../components/trip/ChecklistsByCategory");
  const ReactActual = require("react");
  const ChecklistsEspiado = jest.fn((props) => ReactActual.createElement(actual.default, props));
  return { ...actual, __esModule: true, default: ChecklistsEspiado };
});

jest.mock("../database/offlineViajes", () => ({
  esErrorDeRed: (error) => error instanceof TypeError,
  offlineDisponible: jest.fn(),
  guardarItinerarioOffline: jest.fn(),
  obtenerItinerarioOffline: jest.fn(),
  listarDocumentosOffline: jest.fn(),
  guardarDocumentoOffline: jest.fn(),
  quitarDocumentoOffline: jest.fn(),
}));

jest.mock("../hooks/useItinerarioViewPreference", () => ({
  __esModule: true,
  default: () => ["timeline", jest.fn()],
}));

jest.mock("../components/ui/PrimaryButton", () => {
  const React = require("react");
  const { Pressable, Text } = require("react-native");

  return function PrimaryButton({ label, onPress, testID }) {
    return (
      <Pressable testID={testID || `button-${label}`} onPress={onPress}>
        <Text>{label}</Text>
      </Pressable>
    );
  };
});

const navigation = {
  goBack: jest.fn(),
  navigate: jest.fn(),
  setParams: jest.fn(),
  addListener: jest.fn(() => jest.fn()),
};

const viaje = {
  id: 5,
  title: "Viaje a Mendoza",
  status: "activo",
  hasLeft: false,
  currency: "ARS",
  startDate: "2099-12-01",
  endDate: "2099-12-01",
  admin: { id: 1, nombreCompleto: "Juan Pérez" },
  participants: [{ id: 1, nombreCompleto: "Juan Pérez", role: "administrador", status: "aceptado" }],
  cronograma: [{ id: 11, indiceDia: 1, fecha: "2099-12-01", actividades: [] }],
};

const viajeGuardado = {
  ...viaje,
  cronograma: [
    {
      id: 11,
      indiceDia: 1,
      fecha: "2099-12-01",
      actividades: [
        {
          idActividad: 100,
          nombre: "Desayuno en el hotel",
          horaInicio: "09:00:00",
          horaFin: "10:00:00",
          icono: "mug-hot",
        },
      ],
    },
  ],
};

function documento(overrides = {}) {
  return {
    IdDocumento: 9,
    IdViaje: 5,
    IdCategoriaDocumento: 1,
    NombreCategoria: "Pasajes",
    NombreArchivo: "pasaje.pdf",
    NombreUsuarioSubida: "Juan Pérez",
    EsPublico: true,
    EsPropio: true,
    UrlArchivo: "https://storage.test/pasaje.pdf",
    TamanoBytes: 100,
    ...overrides,
  };
}

const sinRed = () => new TypeError("Network request failed");

function renderPantalla() {
  return render(<TripDetailScreen navigation={navigation} route={{ params: { trip: viaje } }} />);
}

describe("US 127 - Consultar itinerario y documentos sin conexión", () => {
  let alertSpy;

  beforeEach(() => {
    jest.clearAllMocks();
    mockNetInfoListener = null;

    getCurrentUser.mockResolvedValue({ id: 1, nombre: "Juan", apellido: "Pérez" });
    getTripDetail.mockResolvedValue(viaje);
    getVotaciones.mockResolvedValue([]);
    getTripDocuments.mockResolvedValue([]);
    getRepositorioItems.mockResolvedValue([]);
    getTripSettlement.mockResolvedValue({});
    getTripParticipants.mockResolvedValue([]);
    getExpenseCategories.mockResolvedValue([]);
    getSentInvitations.mockResolvedValue([]);
    getTripExpenses.mockResolvedValue([]);
    getActivitySuggestions.mockResolvedValue([]);
    onTripFinishedError.mockImplementation(() => jest.fn());
    getItinerarySocketUrl.mockReturnValue(new Promise(() => {}));

    offlineDisponible.mockReturnValue(true);
    guardarItinerarioOffline.mockReturnValue("2026-10-28T17:00:00.000Z");
    obtenerItinerarioOffline.mockReturnValue(null);
    listarDocumentosOffline.mockReturnValue([]);
    guardarDocumentoOffline.mockResolvedValue({});

    alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  });

  afterEach(() => {
    alertSpy.mockRestore();
  });

  test("con conexión guarda el itinerario para consultarlo después sin conexión", async () => {
    const { queryByTestId } = await renderPantalla();

    await waitFor(() => expect(guardarItinerarioOffline).toHaveBeenCalledWith(viaje));
    expect(queryByTestId("banner-sin-conexion")).toBeNull();
  });

  test("sin conexión muestra el itinerario guardado con el aviso y en solo lectura", async () => {
    getTripDetail.mockRejectedValue(sinRed());
    obtenerItinerarioOffline.mockReturnValue({
      detalle: viajeGuardado,
      sincronizadoEn: "2026-10-28T14:32:00.000Z",
    });

    const { findByText, findByTestId, queryByLabelText, queryByText } = await renderPantalla();

    expect(await findByTestId("banner-sin-conexion")).toBeTruthy();
    await fireEvent.press(await findByText("Itinerario"));

    expect(await findByText("Desayuno en el hotel")).toBeTruthy();
    expect(queryByLabelText("Editar Desayuno en el hotel")).toBeNull();
    expect(queryByText("Agregar actividad")).toBeNull();
    expect(queryByText("Sugerir con IA")).toBeNull();
  });

  test("si el viaje nunca se abrió con conexión, lo informa", async () => {
    getTripDetail.mockRejectedValue(sinRed());

    const { findByText } = await renderPantalla();

    expect(
      await findByText(
        "Este viaje todavía no está disponible sin conexión. Abrilo con conexión al menos una vez."
      )
    ).toBeTruthy();
  });

  test("guardar un documento lo deja disponible sin conexión", async () => {
    const doc = documento();
    getTripDocuments.mockResolvedValue([doc]);

    const { findByText, findByTestId } = await renderPantalla();

    await fireEvent.press(await findByText("Docs"));
    await fireEvent.press(await findByTestId("documento-offline-9"));

    await waitFor(() => expect(guardarDocumentoOffline).toHaveBeenCalledWith(doc));
    expect(await findByText("Disponible sin conexión")).toBeTruthy();
  });

  test("si no hay espacio en el dispositivo, avisa el motivo", async () => {
    getTripDocuments.mockResolvedValue([documento()]);
    guardarDocumentoOffline.mockRejectedValue(
      Object.assign(new Error("No hay espacio suficiente en el dispositivo para guardar este documento."), {
        code: "ESPACIO_INSUFICIENTE",
      })
    );

    const { findByText, findByTestId } = await renderPantalla();

    await fireEvent.press(await findByText("Docs"));
    await fireEvent.press(await findByTestId("documento-offline-9"));

    await waitFor(() =>
      expect(Alert.alert).toHaveBeenCalledWith(
        "No se pudo guardar",
        "No hay espacio suficiente en el dispositivo para guardar este documento."
      )
    );
  });

  test("sin conexión lista los documentos guardados y abre las imágenes en el visor", async () => {
    const foto = documento({ NombreArchivo: "foto.jpg" });
    getTripDetail.mockRejectedValue(sinRed());
    obtenerItinerarioOffline.mockReturnValue({ detalle: viajeGuardado, sincronizadoEn: null });
    getTripDocuments.mockRejectedValue(sinRed());
    listarDocumentosOffline.mockReturnValue([
      { idDocumento: 9, documento: foto, uri: "file:///docs/viajes-offline/5/9-foto.jpg" },
    ]);

    const { findByText, findByTestId, queryByTestId } = await renderPantalla();

    await fireEvent.press(await findByText("Docs"));
    expect(await findByText("foto.jpg")).toBeTruthy();
    expect(queryByTestId("documento-descargar-9")).toBeNull();
    expect(queryByTestId("documento-editar-9")).toBeNull();

    await fireEvent.press(await findByTestId("documento-abrir-9"));

    const visor = await findByTestId("visor-offline-imagen");
    expect(visor.props.source).toEqual({ uri: "file:///docs/viajes-offline/5/9-foto.jpg" });
  });

  test("sin conexión abre un PDF guardado", async () => {
    abrirPdfOffline.mockResolvedValue();
    getTripDetail.mockRejectedValue(sinRed());
    obtenerItinerarioOffline.mockReturnValue({ detalle: viajeGuardado, sincronizadoEn: null });
    getTripDocuments.mockRejectedValue(sinRed());
    listarDocumentosOffline.mockReturnValue([
      { idDocumento: 9, documento: documento(), uri: "file:///docs/viajes-offline/5/9-pasaje.pdf" },
    ]);

    const { findByText, findByTestId } = await renderPantalla();

    await fireEvent.press(await findByText("Docs"));
    await fireEvent.press(await findByTestId("documento-abrir-9"));

    expect(abrirPdfOffline).toHaveBeenCalledWith("file:///docs/viajes-offline/5/9-pasaje.pdf");
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  test("sin conexión avisa si no puede abrir un PDF guardado", async () => {
    abrirPdfOffline.mockRejectedValue(new Error("sin visor"));
    getTripDetail.mockRejectedValue(sinRed());
    obtenerItinerarioOffline.mockReturnValue({ detalle: viajeGuardado, sincronizadoEn: null });
    getTripDocuments.mockRejectedValue(sinRed());
    listarDocumentosOffline.mockReturnValue([
      { idDocumento: 9, documento: documento(), uri: "file:///docs/viajes-offline/5/9-pasaje.pdf" },
    ]);

    const { findByText, findByTestId } = await renderPantalla();

    await fireEvent.press(await findByText("Docs"));
    await fireEvent.press(await findByTestId("documento-abrir-9"));

    await waitFor(() =>
      expect(Alert.alert).toHaveBeenCalledWith(
        "No se pudo abrir",
        "Revisá que tengas instalada una aplicación para ver archivos PDF."
      )
    );
  });

  test("al recuperar la conexión vuelve a cargar el viaje y quita el aviso", async () => {
    getTripDetail.mockRejectedValue(sinRed());
    obtenerItinerarioOffline.mockReturnValue({ detalle: viajeGuardado, sincronizadoEn: null });

    const { findByTestId, queryByTestId } = await renderPantalla();

    expect(await findByTestId("banner-sin-conexion")).toBeTruthy();
    await waitFor(() => expect(mockNetInfoListener).toBeTruthy());

    getTripDetail.mockResolvedValue(viaje);
    await act(async () => {
      mockNetInfoListener({ isConnected: true, isInternetReachable: true });
    });

    await waitFor(() => expect(queryByTestId("banner-sin-conexion")).toBeNull());
  });
});

describe("US 136 - Agendar traslados", () => {
  const refIda = { tipo: "ida", idDestinoOrigen: null, idDestinoLlegada: null };
  const tramoIda = {
    tipo: "ida",
    nombreLlegada: "Bariloche",
    fechaSalida: viaje.cronograma[0].fecha,
    fechaLlegada: viaje.cronograma[0].fecha,
    validez: "valido",
    estado: "pendiente",
    idDiaCronograma: viaje.cronograma[0].id,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    getCurrentUser.mockResolvedValue({ id: 99, nombre: "Otra", apellido: "Persona" });
    getTripDetail.mockResolvedValue({
      ...viaje,
      status: "activo",
      endDate: "2099-12-31",
      admin: { id: 1, nombreCompleto: "Ana Gómez" },
      traslados: [tramoIda],
    });
    getVotaciones.mockResolvedValue([]);
    getTripDocuments.mockResolvedValue([]);
    getRepositorioItems.mockResolvedValue([]);
    getTripSettlement.mockResolvedValue({});
    getTripParticipants.mockResolvedValue([]);
    getExpenseCategories.mockResolvedValue([]);
    getSentInvitations.mockResolvedValue([]);
    getTripExpenses.mockResolvedValue([]);
    getActivitySuggestions.mockResolvedValue([]);
    onTripFinishedError.mockImplementation(() => jest.fn());
    getItinerarySocketUrl.mockReturnValue(new Promise(() => {}));
    offlineDisponible.mockReturnValue(false);
    hideTransfer.mockResolvedValue({ message: "ok" });
  });

  async function abrirItinerario() {
    const utils = await renderPantalla();
    await fireEvent.press(await utils.findByText("Itinerario"));
    return utils;
  }

  test("CP1 y CP13: el primer día muestra la tarjeta y el formulario, al administrador", async () => {
    const utils = await abrirItinerario();

    expect(await utils.findByText("¿Cómo llegan a Bariloche?")).toBeTruthy();

    await fireEvent.press(utils.getByText("Agendar"));

    expect(await utils.findByText("Traslado a Bariloche")).toBeTruthy();
    expect(utils.getByText(/Solo Ana Gómez \(administrador\/a\) puede cambiarlos\./)).toBeTruthy();
  });

  test("CP11: ocultar llama al backend y recarga el viaje", async () => {
    const utils = await abrirItinerario();
    await utils.findByText("¿Cómo llegan a Bariloche?");
    const cargas = getTripDetail.mock.calls.length;

    await fireEvent.press(utils.getByText("Ocultar"));

    await waitFor(() => expect(hideTransfer).toHaveBeenCalledWith(viaje.id, refIda, true));
    await waitFor(() => expect(getTripDetail.mock.calls.length).toBeGreaterThan(cargas));
  });

  function conTramoOculto() {
    getTripDetail.mockResolvedValue({
      ...viaje,
      status: "activo",
      endDate: "2099-12-31",
      admin: { id: 1, nombreCompleto: "Ana Gómez" },
      traslados: [{ ...tramoIda, estado: "oculto" }],
    });
  }

  test("CP11: la lista agrupa los días por destino, con sus accesos", async () => {
    getTripDetail.mockResolvedValue({
      ...viaje,
      status: "activo",
      startDate: "2099-12-01",
      endDate: "2099-12-03",
      admin: { id: 1, nombreCompleto: "Ana Gómez" },
      destinations: [
        { id: 1, name: "Bariloche", noches: 1, nochesEnViaje: 0 },
        { id: 2, name: "Mendoza", noches: 1, nochesEnViaje: 0 },
      ],
      cronograma: [
        { id: 11, indiceDia: 1, fecha: "2099-12-01", actividades: [] },
        { id: 12, indiceDia: 2, fecha: "2099-12-02", actividades: [] },
        { id: 13, indiceDia: 3, fecha: "2099-12-03", actividades: [] },
      ],
    });

    const utils = await abrirItinerario();

    expect(await utils.findByTestId("accesos-destino")).toBeTruthy();
    expect(utils.getByTestId("encabezado-destino-0")).toBeTruthy();
    expect(utils.getByTestId("encabezado-destino-1")).toBeTruthy();
    expect(utils.getByText("Día 1 · Sin actividades")).toBeTruthy();
    expect(utils.queryByText(/Estás en/)).toBeNull();
    // Solo llevan chip el día de traslado y el último día.
    expect(utils.getAllByTestId("chip-dia")).toHaveLength(2);
    expect(utils.getByText("Último día")).toBeTruthy();
  });

  test("CP14: un viaje de un destino sigue como antes", async () => {
    getTripDetail.mockResolvedValue({
      ...viaje,
      status: "activo",
      destinations: [{ id: 1, name: "Mendoza", noches: null, nochesEnViaje: 0 }],
    });

    const utils = await abrirItinerario();

    expect(await utils.findByText(/^Día 1 ·/)).toBeTruthy();
    expect(utils.queryByTestId("accesos-destino")).toBeNull();
    expect(utils.queryByText(/Estás en/)).toBeNull();
  });

  test("Mostrar quita el ocultamiento y recarga el viaje", async () => {
    conTramoOculto();
    const utils = await abrirItinerario();
    await utils.findByText("Llegada a Bariloche oculta");
    const cargas = getTripDetail.mock.calls.length;

    await fireEvent.press(utils.getByText("Mostrar"));

    await waitFor(() => expect(hideTransfer).toHaveBeenCalledWith(viaje.id, refIda, false));
    await waitFor(() => expect(getTripDetail.mock.calls.length).toBeGreaterThan(cargas));
  });

  test("Agendar desde la línea oculta abre el formulario", async () => {
    conTramoOculto();
    const utils = await abrirItinerario();
    await utils.findByText("Llegada a Bariloche oculta");

    await fireEvent.press(utils.getByText("Agendar"));

    expect(await utils.findByText("Traslado a Bariloche")).toBeTruthy();
    expect(hideTransfer).not.toHaveBeenCalled();
  });
});

// Cada tarjeta con buscador tiene su propia ref. Antes "Documentos" e "Información
// relevante" compartían la de gastos: al enfocar el buscador de documentos la pantalla
// saltaba a "Información relevante". A Checklists no le llegaban ni el scroll ni la ref,
// así que no se desplazaba al abrir una categoría ni al enfocar el buscador.
describe("buscadores y categorías: llevar a la vista la tarjeta correcta", () => {
  let alertSpy;

  beforeEach(() => {
    jest.clearAllMocks();
    mockNetInfoListener = null;

    getCurrentUser.mockResolvedValue({ id: 1, nombre: "Juan", apellido: "Pérez" });
    getTripDetail.mockResolvedValue(viaje);
    getVotaciones.mockResolvedValue([]);
    getTripDocuments.mockResolvedValue([documento()]);
    getRepositorioItems.mockResolvedValue([]);
    getTripSettlement.mockResolvedValue({});
    getTripParticipants.mockResolvedValue([]);
    getExpenseCategories.mockResolvedValue([]);
    getSentInvitations.mockResolvedValue([]);
    getTripExpenses.mockResolvedValue([]);
    getActivitySuggestions.mockResolvedValue([]);
    getChecklists.mockResolvedValue([]);
    getChecklistCategories.mockResolvedValue([]);
    onTripFinishedError.mockImplementation(() => jest.fn());
    getItinerarySocketUrl.mockReturnValue(new Promise(() => {}));

    offlineDisponible.mockReturnValue(true);
    guardarItinerarioOffline.mockReturnValue("2026-10-28T17:00:00.000Z");
    obtenerItinerarioOffline.mockReturnValue(null);
    listarDocumentosOffline.mockReturnValue([]);

    alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  });

  afterEach(() => {
    alertSpy.mockRestore();
  });

  const nodoCentrado = () => centerInScroll.mock.calls.at(-1)?.[1];

  test("CP7 enfocar el buscador de documentos lleva a la tarjeta Documentos, no a Información relevante", async () => {
    const utils = await renderPantalla();

    await fireEvent.press(await utils.findByText("Docs"));
    expect(await utils.findByTestId("docs-informacion-card")).toBeTruthy();

    await act(async () => {
      fireEvent(await utils.findByTestId("documentos-buscador"), "focus");
    });

    await waitFor(() => expect(centerInScroll).toHaveBeenCalled());
    expect(nodoCentrado()?.props.testID).toBe("docs-documentos-card");
  });

  test("CP8 y CP9 Checklists recibe el scroll y su propia tarjeta, y enfocar el buscador la lleva a la vista", async () => {
    // Sin tareas no se muestra el buscador.
    getChecklists.mockResolvedValue([
      {
        IdChecklist: 5,
        Nombre: "Comprar vuelos",
        Completada: false,
        EsPropio: true,
        Responsables: [],
        CategoriaChecklist: { IdCategoriaChecklist: 1, Nombre: "Documentación" },
        PuedeCompletar: true,
        PuedeSerPrivada: true,
        EsPrivada: false,
      },
    ]);
    const utils = await renderPantalla();

    // "Checklist" también es el título de una tarjeta del Resumen: se toca la pestaña.
    await fireEvent.press(await utils.findByRole("tab", { name: "Checklist" }));
    const buscador = await utils.findByTestId("checklist-buscador");

    // Con estas props, abrir una categoría usa el mismo desplazamiento que Gastos y Documentos.
    const props = ChecklistsByCategory.mock.calls.at(-1)[0];
    expect(props.scrollRef?.current).toBeTruthy();
    expect(props.cardRef?.current?.props.testID).toBe("checklists-lista");

    await act(async () => {
      fireEvent(buscador, "focus");
    });

    await waitFor(() => expect(centerInScroll).toHaveBeenCalled());
    expect(nodoCentrado()?.props.testID).toBe("checklists-lista");
  });

  describe("CP2 invitar participante desde Grupo", () => {
    const osOriginal = Platform.OS;
    afterEach(() => {
      Platform.OS = osOriginal;
    });

    async function enfocarBuscadorInvitar() {
      const utils = await renderPantalla();
      await fireEvent.press(await utils.findByRole("tab", { name: "Grupo" }));
      await fireEvent.press(await utils.findByTestId("group-invite-toggle"));
      await act(async () => {
        fireEvent(await utils.findByPlaceholderText("Busca por usuario o correo"), "focus");
      });
      return utils;
    }

    test("en la web, enfocar el buscador lleva el panel de invitar por encima del teclado", async () => {
      Platform.OS = "web";
      await enfocarBuscadorInvitar();

      await waitFor(() => expect(centerInScroll).toHaveBeenCalled());
      expect(nodoCentrado()?.props.testID).toBe("grupo-invite-panel");
    });

    test("en Android/iOS no desplaza nada", async () => {
      await enfocarBuscadorInvitar();
      await new Promise((resolve) => setTimeout(resolve, 450));

      expect(centerInScroll).not.toHaveBeenCalled();
    });

    test("en la web con la técnica B del teclado no desplaza: lo hace mostrarCampoEnfocado", async () => {
      Platform.OS = "web";
      const desactivar = activarTecladoUnificado();
      try {
        await enfocarBuscadorInvitar();
        await new Promise((resolve) => setTimeout(resolve, 450));

        expect(centerInScroll).not.toHaveBeenCalled();
      } finally {
        desactivar();
      }
    });
  });

  test("con la técnica B en la web, enfocar el buscador de documentos no salta a la tarjeta", async () => {
    const osOriginal = Platform.OS;
    Platform.OS = "web";
    const desactivar = activarTecladoUnificado();
    try {
      const utils = await renderPantalla();
      await fireEvent.press(await utils.findByRole("tab", { name: "Docs" }));
      await act(async () => {
        fireEvent(await utils.findByTestId("documentos-buscador"), "focus");
      });
      await new Promise((resolve) => setTimeout(resolve, 450));

      expect(centerInScroll).not.toHaveBeenCalled();
    } finally {
      desactivar();
      Platform.OS = osOriginal;
    }
  });
});
