import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { Platform } from "react-native";

import ProposeSuggestionsVoteScreen, {
  cierrePorDefecto,
  inicioDeFranja,
  tituloPredefinido,
  toISOConOffset,
} from "../screens/ProposeSuggestionsVoteScreen";
import { createVotacionDesdeSugerencias } from "../services/api";

const mockSelectores = {};

jest.mock("../services/api", () => ({ createVotacionDesdeSugerencias: jest.fn() }));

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

const DIA = { fechaRaw: "2099-06-15", dayIndex: 2 };
const FRANJA = { inicio: "15:00", fin: "18:00" };
const SUGERENCIAS = [
  {
    IdSugerenciaActividad: 31,
    Nombre: "Museo de arte",
    LugarNombre: "Centro",
    HoraInicio: "15:00:00",
    HoraFin: "16:30:00",
    CostoEstimadoARS: 15000,
  },
  {
    IdSugerenciaActividad: 32,
    Nombre: "Paseo por el parque",
    LugarNombre: "Parque central",
    HoraInicio: "16:00:00",
    HoraFin: "18:00:00",
    CostoEstimadoARS: 0,
  },
];
const CIERRE = new Date(2099, 5, 15, 14, 0, 0, 0);
const sistemaOriginal = Platform.OS;

function fechaCorta(fecha) {
  return new Intl.DateTimeFormat("es-AR", {
    weekday: "short",
    day: "2-digit",
    month: "short",
  }).format(fecha);
}

function pantalla(props = {}) {
  return (
    <ProposeSuggestionsVoteScreen
      visible
      tripId={7}
      dia={DIA}
      franja={FRANJA}
      sugerencias={SUGERENCIAS}
      onClose={jest.fn()}
      onCreada={jest.fn()}
      {...props}
    />
  );
}

async function usarSelector(nombre, ...argumentos) {
  await act(async () => {
    mockSelectores[nombre].onChange(...argumentos);
  });
}

async function crear(utils) {
  await fireEvent.press(utils.getByText("Crear votación"));
}

beforeEach(() => {
  jest.clearAllMocks();
  createVotacionDesdeSugerencias.mockReset();
  createVotacionDesdeSugerencias.mockResolvedValue({ IdVotacion: 55 });
  Object.keys(mockSelectores).forEach((clave) => delete mockSelectores[clave]);
  Platform.OS = "ios";
});

afterAll(() => {
  Platform.OS = sistemaOriginal;
});

describe("reglas para proponer sugerencias", () => {
  it("combina la fecha del día con la hora de la franja", () => {
    expect(inicioDeFranja("2026-12-15T00:00:00", "15:30:00")).toEqual(
      new Date(2026, 11, 15, 15, 30)
    );
  });

  it.each([
    [null, "15:00"],
    ["2026-12-15", null],
    ["sin fecha", "15:00"],
    ["2026-12-15", "hora"],
  ])("rechaza la fecha %s con la hora %s", (fecha, hora) => {
    expect(inicioDeFranja(fecha, hora)).toBeNull();
  });

  it("arma el título con el día y la franja", () => {
    expect(tituloPredefinido("2026-12-15", FRANJA)).toBe(
      "¿Qué hacemos el martes 15 de diciembre de 15:00 a 18:00?"
    );
    expect(tituloPredefinido(null, FRANJA)).toBe("¿Qué hacemos de 15:00 a 18:00?");
    expect(tituloPredefinido(null, null)).toBe("¿Qué hacemos?");
  });

  it.each([
    ["una hora antes", [15, 0, 0], [14, 0]],
    ["una hora antes con cinco minutos de margen", [11, 5, 0], [10, 5]],
    ["a mitad de camino si falta poco", [10, 40, 0], [10, 20]],
    ["a mitad de camino si una hora antes queda muy cerca", [11, 4, 0], [10, 32]],
  ])("propone cerrar %s", (_caso, inicio, esperado) => {
    const ahora = new Date(2026, 11, 15, 10, 0, 0, 0);
    expect(cierrePorDefecto(new Date(2026, 11, 15, ...inicio), ahora)).toEqual(
      new Date(2026, 11, 15, ...esperado)
    );
  });

  it("no propone un cierre si no queda tiempo o falta el inicio", () => {
    const ahora = new Date(2026, 11, 15, 10, 0, 0, 0);
    expect(cierrePorDefecto(new Date(2026, 11, 15, 10, 1, 0), ahora)).toBeNull();
    expect(cierrePorDefecto(new Date(2026, 11, 15, 10, 1, 30), ahora)).toBeNull();
    expect(cierrePorDefecto(null, ahora)).toBeNull();
    expect(cierrePorDefecto(new Date("inválida"), ahora)).toBeNull();
  });

  it.each([
    [180, "-03:00"],
    [0, "+00:00"],
    [-330, "+05:30"],
  ])("incluye la zona horaria cuando el desfase es %s", (desfase, esperado) => {
    const fecha = new Date(2026, 11, 15, 9, 5);
    fecha.getTimezoneOffset = () => desfase;
    expect(toISOConOffset(fecha)).toBe(`2026-12-15T09:05:00${esperado}`);
  });
});

describe("pantalla para proponer sugerencias", () => {
  it("no se muestra si está cerrada o falta la franja", async () => {
    const utils = await render(pantalla({ visible: false }));
    expect(utils.queryByText("Proponer a votación")).toBeNull();
    await utils.rerender(pantalla({ franja: null }));
    expect(utils.queryByText("Proponer a votación")).toBeNull();
  });

  it("muestra las propuestas con su lugar, horario y costo", async () => {
    const utils = await render(pantalla());
    expect(utils.getByText("Día 2 · 15:00 – 18:00")).toBeTruthy();
    expect(utils.getByText("Museo de arte")).toBeTruthy();
    expect(utils.getByText("Centro")).toBeTruthy();
    expect(utils.getByText("15:00 – 16:30")).toBeTruthy();
    expect(
      utils.getByText(`ARS $ ${(15000).toLocaleString("es-AR")} por persona`)
    ).toBeTruthy();
    expect(utils.getByText("Paseo por el parque")).toBeTruthy();
    expect(utils.getByText("Gratis")).toBeTruthy();
  });

  it("crea la votación con los valores propuestos", async () => {
    const onCreada = jest.fn();
    const utils = await render(pantalla({ onCreada }));
    await crear(utils);

    await waitFor(() => expect(onCreada).toHaveBeenCalledWith({ IdVotacion: 55 }));
    expect(createVotacionDesdeSugerencias).toHaveBeenCalledWith({
      idViaje: 7,
      idsSugerencias: [31, 32],
      nombre: null,
      fechaCierre: toISOConOffset(CIERRE),
    });
  });

  it("envía sin espacios el título editado", async () => {
    const utils = await render(pantalla());
    await fireEvent.changeText(
      utils.getByTestId("propuesta-votacion-titulo"),
      "  ¿Museo o parque?  "
    );
    await crear(utils);
    expect(createVotacionDesdeSugerencias).toHaveBeenCalledWith(
      expect.objectContaining({ nombre: "¿Museo o parque?" })
    );
  });

  it("exige un título antes de crear", async () => {
    const utils = await render(pantalla());
    await fireEvent.changeText(utils.getByTestId("propuesta-votacion-titulo"), "   ");
    expect(utils.queryByText("El título es obligatorio.")).toBeNull();
    await crear(utils);
    expect(utils.getByText("El título es obligatorio.")).toBeTruthy();
    expect(createVotacionDesdeSugerencias).not.toHaveBeenCalled();
  });

  it("informa el error del servidor y permite reintentar", async () => {
    const onCreada = jest.fn();
    createVotacionDesdeSugerencias.mockRejectedValueOnce(
      new Error("Una sugerencia ya está en votación.")
    );
    const utils = await render(pantalla({ onCreada }));
    await crear(utils);
    expect(await utils.findByText("Una sugerencia ya está en votación.")).toBeTruthy();
    expect(onCreada).not.toHaveBeenCalled();

    await crear(utils);
    await waitFor(() => expect(onCreada).toHaveBeenCalledTimes(1));
    expect(utils.queryByText("Una sugerencia ya está en votación.")).toBeNull();
  });

  it("usa un mensaje de respaldo si el error no tiene detalle", async () => {
    createVotacionDesdeSugerencias.mockRejectedValue({});
    const utils = await render(pantalla());
    await crear(utils);
    expect(await utils.findByText("No se pudo crear la votación.")).toBeTruthy();
  });

  it("no permite votar una franja que ya empezó", async () => {
    const utils = await render(pantalla({ dia: { fechaRaw: "2020-01-01", dayIndex: 1 } }));
    expect(utils.getByText("Elegí una fecha")).toBeTruthy();
    expect(
      utils.getByText("La franja ya empezó o está por empezar: no queda tiempo para votar.")
    ).toBeTruthy();
    await crear(utils);
    expect(createVotacionDesdeSugerencias).not.toHaveBeenCalled();
  });

  it("no permite cerrar después del inicio ni en el pasado", async () => {
    const utils = await render(pantalla());
    await usarSelector("calendario", "2099-06-16");
    expect(utils.getByText(/La votación tiene que cerrar antes de las 15:00/)).toBeTruthy();
    await crear(utils);

    await usarSelector("calendario", "2020-01-01");
    expect(
      utils.getByText("La fecha y hora de cierre tiene que ser posterior a ahora.")
    ).toBeTruthy();
    await crear(utils);
    expect(createVotacionDesdeSugerencias).not.toHaveBeenCalled();
  });

  it("elige otra fecha desde el calendario e ignora valores inválidos", async () => {
    const utils = await render(pantalla());
    await fireEvent.press(utils.getByText(fechaCorta(CIERRE)));
    expect(utils.getByTestId("calendario")).toBeTruthy();

    await usarSelector("calendario", "2099-06-14");
    await usarSelector("calendario", "");
    await usarSelector("calendario", "inválida");
    await act(async () => mockSelectores.calendario.onClose());
    expect(utils.queryByTestId("calendario")).toBeNull();

    await crear(utils);
    expect(createVotacionDesdeSugerencias).toHaveBeenCalledWith(
      expect.objectContaining({ fechaCierre: toISOConOffset(new Date(2099, 5, 14, 14, 0)) })
    );
  });

  it("en iPhone aplica la hora solo al tocar Listo", async () => {
    const utils = await render(pantalla());
    await fireEvent.press(utils.getByText("14:00"));
    await usarSelector("reloj", { type: "set" }, new Date(2099, 5, 15, 12, 30));
    expect(utils.getByText("14:00")).toBeTruthy();

    await fireEvent.press(utils.getByText("Listo"));
    expect(utils.getByText("12:30")).toBeTruthy();
    expect(utils.queryByTestId("reloj")).toBeNull();
  });

  it("en Android aplica la hora confirmada e ignora la cancelada", async () => {
    Platform.OS = "android";
    const utils = await render(pantalla());
    await fireEvent.press(utils.getByText("14:00"));
    await usarSelector("reloj", { type: "dismissed" });
    expect(utils.getByText("14:00")).toBeTruthy();
    expect(utils.queryByTestId("reloj")).toBeNull();

    await fireEvent.press(utils.getByText("14:00"));
    await usarSelector("reloj", { type: "set" }, new Date(2099, 5, 15, 11, 15));
    expect(utils.getByText("11:15")).toBeTruthy();
  });

  it("en la web cambia la fecha y la hora e ignora valores vacíos", async () => {
    Platform.OS = "web";
    const utils = await render(pantalla());
    await usarSelector("web-date", "2099-06-14");
    await usarSelector("web-time", "12:45");
    await usarSelector("web-time", "");
    await usarSelector("web-time", "hora:mal");
    expect(utils.getByText("12:45")).toBeTruthy();

    await crear(utils);
    expect(createVotacionDesdeSugerencias).toHaveBeenCalledWith(
      expect.objectContaining({ fechaCierre: toISOConOffset(new Date(2099, 5, 14, 12, 45)) })
    );
  });

  it("avisa al cerrar y restablece el título al volver a abrir", async () => {
    const onClose = jest.fn();
    const utils = await render(pantalla({ onClose }));
    await fireEvent.changeText(utils.getByTestId("propuesta-votacion-titulo"), "Otro título");
    await fireEvent.press(utils.getByTestId("cerrar-propuesta-votacion"));
    expect(onClose).toHaveBeenCalledTimes(1);

    await utils.rerender(pantalla({ onClose, visible: false }));
    await utils.rerender(pantalla({ onClose }));
    expect(utils.getByDisplayValue(tituloPredefinido(DIA.fechaRaw, FRANJA))).toBeTruthy();
  });
});