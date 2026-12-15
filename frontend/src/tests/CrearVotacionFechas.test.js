import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { Alert, Platform, ScrollView } from "react-native";

import CrearVotacionScreen from "../screens/CreateVotationScreen";
import { createVotacion } from "../services/api";

const mockSelectores = {};

jest.mock("../services/api", () => ({ createVotacion: jest.fn() }));

jest.mock("../components/ui/DatePickerModal", () => {
  const { View } = require("react-native");
  return {
    __esModule: true,
    default: (props) => {
      mockSelectores.calendario = props;
      return props.visible ? <View testID="calendario" /> : null;
    },
  };
});

jest.mock("../components/ui/WebPickerOverlay", () => ({
  __esModule: true,
  default: (props) => {
    mockSelectores[`web-${props.type}`] = props;
    return null;
  },
}));

jest.mock("@react-native-community/datetimepicker", () => {
  const { View } = require("react-native");
  return {
    __esModule: true,
    default: (props) => {
      mockSelectores.reloj = props;
      return <View testID="reloj" />;
    },
  };
});

const sistemaOriginal = Platform.OS;
let alertSpy;

function pantalla(props = {}) {
  return (
    <CrearVotacionScreen
      visible
      IdViaje={7}
      onClose={jest.fn()}
      onVotacionCreada={jest.fn()}
      {...props}
    />
  );
}

function textoFechaInicial() {
  const fecha = new Date();
  fecha.setHours(23, 59, 0, 0);
  return new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
    .format(fecha)
    .split(",")[0];
}

async function usarSelector(nombre, ...argumentos) {
  await act(async () => {
    mockSelectores[nombre].onChange(...argumentos);
  });
}

async function completarYCrear(utils) {
  await fireEvent.changeText(
    utils.getByPlaceholderText("¿Qué hacemos el segundo día?"),
    "¿Dónde cenamos?"
  );
  await fireEvent.changeText(utils.getByPlaceholderText("Propuesta 1"), "Parrilla");
  await fireEvent.changeText(utils.getByPlaceholderText("Propuesta 2"), "Sushi");
  await fireEvent.press(utils.getByText("Crear votación"));
}

function esperarCierre(...partes) {
  expect(createVotacion).toHaveBeenCalledWith(
    expect.objectContaining({ fechaCierre: new Date(...partes).toISOString() })
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  createVotacion.mockReset();
  createVotacion.mockResolvedValue({ IdVotacion: 55 });
  Object.keys(mockSelectores).forEach((clave) => delete mockSelectores[clave]);
  Platform.OS = "ios";
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
});

afterEach(() => {
  alertSpy.mockRestore();
});

afterAll(() => {
  Platform.OS = sistemaOriginal;
});

describe("cierre de una votación", () => {
  it("cambia la fecha y conserva la hora", async () => {
    const utils = await render(pantalla());
    await fireEvent.press(utils.getByText(textoFechaInicial()));
    expect(utils.getByTestId("calendario")).toBeTruthy();

    await usarSelector("calendario", "2099-06-15");
    await act(async () => mockSelectores.calendario.onClose());
    expect(utils.queryByTestId("calendario")).toBeNull();

    await completarYCrear(utils);
    esperarCierre(2099, 5, 15, 23, 59, 0, 0);
  });

  it("en iPhone aplica la hora solo al tocar Listo", async () => {
    const utils = await render(pantalla());
    await usarSelector("calendario", "2099-06-15");
    await fireEvent.press(utils.getByText("23:59"));
    await usarSelector("reloj", { type: "set" }, new Date(2099, 5, 15, 20, 15));
    expect(utils.getByText("23:59")).toBeTruthy();

    await fireEvent.press(utils.getByText("Listo"));
    expect(utils.getByText("20:15")).toBeTruthy();
    expect(utils.queryByTestId("reloj")).toBeNull();

    await completarYCrear(utils);
    esperarCierre(2099, 5, 15, 20, 15, 0, 0);
  });

  it("en Android aplica la hora confirmada e ignora la cancelada", async () => {
    Platform.OS = "android";
    const utils = await render(pantalla());
    await fireEvent.press(utils.getByText("23:59"));
    await usarSelector("reloj", { type: "dismissed" });
    expect(utils.getByText("23:59")).toBeTruthy();
    expect(utils.queryByTestId("reloj")).toBeNull();

    await fireEvent.press(utils.getByText("23:59"));
    await usarSelector("reloj", { type: "set" }, new Date(2099, 5, 15, 19, 30));
    expect(utils.getByText("19:30")).toBeTruthy();
  });

  it("en la web cambia la fecha y la hora e ignora valores vacíos", async () => {
    Platform.OS = "web";
    const utils = await render(pantalla());
    await usarSelector("web-date", "2099-06-15");
    await usarSelector("web-date", "");
    await usarSelector("web-time", "18:45");
    await usarSelector("web-time", "");
    expect(utils.getByText("18:45")).toBeTruthy();

    await completarYCrear(utils);
    esperarCierre(2099, 5, 15, 18, 45, 0, 0);
  });

  it("rechaza una fecha de cierre pasada", async () => {
    const utils = await render(pantalla());
    await usarSelector("calendario", "2020-01-01");
    await completarYCrear(utils);
    expect(utils.getByText("La fecha y hora de cierre debe ser futura")).toBeTruthy();
    expect(createVotacion).not.toHaveBeenCalled();
  });
});

describe("formulario de votación", () => {
  it("empieza vacío al volver a abrirlo", async () => {
    const utils = await render(pantalla());
    await fireEvent.changeText(
      utils.getByPlaceholderText("¿Qué hacemos el segundo día?"),
      "¿Dónde cenamos?"
    );
    await fireEvent.press(utils.getByText("Agregar"));
    expect(utils.getByPlaceholderText("Propuesta 3")).toBeTruthy();

    await utils.rerender(pantalla({ visible: false }));
    await utils.rerender(pantalla());
    expect(utils.queryByDisplayValue("¿Dónde cenamos?")).toBeNull();
    expect(utils.queryByPlaceholderText("Propuesta 3")).toBeNull();
  });

  it("en el celular lleva a la vista el campo enfocado", async () => {
    const scrollSpy = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => {});
    try {
      const utils = await render(pantalla());
      const titulo = utils.getByPlaceholderText("¿Qué hacemos el segundo día?");
      await fireEvent(titulo, "layout", {
        nativeEvent: { layout: { x: 0, y: 200, width: 300, height: 48 } },
      });
      await fireEvent(titulo, "focus");
      await waitFor(() => expect(scrollSpy).toHaveBeenCalledWith({ y: 120, animated: true }), {
        timeout: 5000,
      });
    } finally {
      scrollSpy.mockRestore();
    }
  });
});