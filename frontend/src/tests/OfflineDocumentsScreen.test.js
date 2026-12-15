import { act, fireEvent, render } from "@testing-library/react-native";

import OfflineDocumentsScreen, { formatearTamano } from "../screens/OfflineDocumentsScreen";
import { appAlert } from "../components/ui/AppDialog";
import { quitarDocumentoOffline, resumenEspacioOffline } from "../database/offlineViajes";

jest.mock("@expo/vector-icons", () => ({ FontAwesome6: () => null }));

jest.mock("@react-navigation/native", () => ({
  useFocusEffect: (callback) => {
    const { useEffect } = require("react");
    useEffect(callback, [callback]);
  },
}));

jest.mock("../database/offlineViajes", () => ({
  quitarDocumentoOffline: jest.fn(),
  resumenEspacioOffline: jest.fn(),
}));

jest.mock("../components/ui/AppDialog", () => ({ appAlert: jest.fn() }));

jest.mock("../hooks/useResponsive", () => ({
  __esModule: true,
  default: () => ({ isDesktop: false }),
}));

jest.mock("../components/layout/ScreenContainer", () => {
  const { View } = require("react-native");
  return { __esModule: true, default: ({ children }) => <View>{children}</View> };
});

jest.mock("../components/ui/EmptyState", () => {
  const { Text, View } = require("react-native");
  return {
    __esModule: true,
    default: ({ title, testID }) => (
      <View testID={testID}>
        <Text>{title}</Text>
      </View>
    ),
  };
});

jest.mock("../components/ui/ListRow", () => {
  const { Pressable, Text } = require("react-native");
  return {
    __esModule: true,
    default: ({ title, subtitle, onPress, testID }) => (
      <Pressable testID={testID} onPress={onPress}>
        <Text>{title}</Text>
        <Text>{subtitle}</Text>
      </Pressable>
    ),
  };
});

jest.mock("../components/ui/ScreenHeader", () => {
  const { Pressable, Text, View } = require("react-native");
  return {
    __esModule: true,
    default: ({ title, subtitle, onBack, backTestID }) => (
      <View>
        <Pressable testID={backTestID} onPress={onBack}>
          <Text>Volver</Text>
        </Pressable>
        <Text>{title}</Text>
        <Text>{subtitle}</Text>
      </View>
    ),
  };
});

jest.mock("../components/ui/SectionCard", () => {
  const { Text, View } = require("react-native");
  return {
    __esModule: true,
    default: ({ label, children, testID }) => (
      <View testID={testID}>
        <Text>{label}</Text>
        {children}
      </View>
    ),
  };
});

const VACIO = { viajes: [], totalBytes: 0 };
const CON_DOCUMENTOS = {
  totalBytes: 3072,
  viajes: [
    {
      idViaje: 5,
      titulo: "Viaje a Salta",
      tamanoBytes: 3072,
      documentos: [
        {
          idDocumento: 1,
          tamanoBytes: 2048,
          documento: { NombreArchivo: "pasaje.jpg", NombreCategoria: "Pasajes" },
        },
        {
          idDocumento: 2,
          tamanoBytes: 1024,
          documento: { NombreArchivo: "hotel.jpg", NombreCategoria: "Alojamiento" },
        },
      ],
    },
  ],
};

async function renderPantalla() {
  const navigation = { goBack: jest.fn() };
  const utils = await render(<OfflineDocumentsScreen navigation={navigation} />);
  return { ...utils, navigation };
}

async function elegirEnDialogo(texto) {
  const botones = appAlert.mock.calls.at(-1)[2];
  await act(async () => {
    botones.find((boton) => boton.text === texto).onPress?.();
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  resumenEspacioOffline.mockReset();
  resumenEspacioOffline.mockReturnValue(CON_DOCUMENTOS);
});

describe("formatearTamano", () => {
  it.each([
    [0, "0 KB"],
    [null, "0 KB"],
    [-5, "0 KB"],
    ["texto", "0 KB"],
    [100, "1 KB"],
    [2048, "2 KB"],
    [1572864, "1,5 MB"],
  ])("convierte %s en %s", (bytes, esperado) => {
    expect(formatearTamano(bytes)).toBe(esperado);
  });
});

describe("Documentos sin conexión", () => {
  it("informa cuando no hay documentos guardados", async () => {
    resumenEspacioOffline.mockReturnValue(VACIO);
    const utils = await renderPantalla();

    expect(await utils.findByTestId("offline-docs-empty")).toBeTruthy();
    expect(utils.getByText("Guardá documentos desde la pestaña Docs de cada viaje")).toBeTruthy();
  });

  it("muestra los documentos por viaje y el espacio que ocupan", async () => {
    const utils = await renderPantalla();

    expect(await utils.findByText("Viaje a Salta · 3 KB")).toBeTruthy();
    expect(utils.getByText("Ocupan 3 KB en este dispositivo")).toBeTruthy();
    expect(utils.getByText("pasaje.jpg")).toBeTruthy();
    expect(utils.getByText("Pasajes · 2 KB")).toBeTruthy();
    expect(utils.getByText("hotel.jpg")).toBeTruthy();
    expect(utils.getByText("Alojamiento · 1 KB")).toBeTruthy();
    expect(utils.queryByTestId("offline-docs-empty")).toBeNull();
  });

  it("usa textos de respaldo si faltan los datos del documento", async () => {
    resumenEspacioOffline.mockReturnValue({
      totalBytes: 0,
      viajes: [
        {
          idViaje: 5,
          titulo: "Viaje",
          tamanoBytes: 0,
          documentos: [{ idDocumento: 1, tamanoBytes: 0, documento: null }],
        },
      ],
    });
    const utils = await renderPantalla();

    expect(await utils.findByText("Documento")).toBeTruthy();
    expect(utils.getByText("Sin categoría · 0 KB")).toBeTruthy();

    await fireEvent.press(utils.getByTestId("offline-docs-documento-1"));
    expect(appAlert.mock.calls[0][1]).toContain('"Documento" va a dejar de estar disponible');
  });

  it("pide confirmación y no quita el documento si se cancela", async () => {
    const utils = await renderPantalla();
    await fireEvent.press(await utils.findByTestId("offline-docs-documento-1"));

    expect(appAlert).toHaveBeenCalledWith(
      "Quitar del dispositivo",
      expect.stringContaining("pasaje.jpg"),
      expect.any(Array)
    );

    await elegirEnDialogo("Cancelar");
    expect(quitarDocumentoOffline).not.toHaveBeenCalled();
    expect(utils.getByText("pasaje.jpg")).toBeTruthy();
  });

  it("quita el documento confirmado y actualiza la lista", async () => {
    const utils = await renderPantalla();
    await fireEvent.press(await utils.findByTestId("offline-docs-documento-1"));

    resumenEspacioOffline.mockReturnValue({
      totalBytes: 1024,
      viajes: [
        {
          ...CON_DOCUMENTOS.viajes[0],
          tamanoBytes: 1024,
          documentos: [CON_DOCUMENTOS.viajes[0].documentos[1]],
        },
      ],
    });
    await elegirEnDialogo("Quitar");

    expect(quitarDocumentoOffline).toHaveBeenCalledTimes(1);
    expect(quitarDocumentoOffline).toHaveBeenCalledWith(1);
    expect(utils.queryByText("pasaje.jpg")).toBeNull();
    expect(utils.getByText("hotel.jpg")).toBeTruthy();
  });

  it("quita todos los documentos del viaje al confirmar", async () => {
    const utils = await renderPantalla();
    await fireEvent.press(await utils.findByTestId("offline-docs-quitar-viaje-5"));

    expect(appAlert).toHaveBeenCalledWith(
      "Quitar documentos del viaje",
      expect.stringContaining("Viaje a Salta"),
      expect.any(Array)
    );
    expect(quitarDocumentoOffline).not.toHaveBeenCalled();

    resumenEspacioOffline.mockReturnValue(VACIO);
    await elegirEnDialogo("Quitar todos");

    expect(quitarDocumentoOffline.mock.calls).toEqual([[1], [2]]);
    expect(utils.getByTestId("offline-docs-empty")).toBeTruthy();
  });

  it("vuelve a la pantalla anterior", async () => {
    const utils = await renderPantalla();
    await fireEvent.press(utils.getByTestId("offline-docs-back-button"));
    expect(utils.navigation.goBack).toHaveBeenCalledTimes(1);
  });
});