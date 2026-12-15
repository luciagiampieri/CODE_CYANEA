import { act, fireEvent, render, waitFor } from "@testing-library/react-native";

import DaySuggestionsScreen from "../screens/DaySuggestionsScreen";
import { appAlert } from "../components/ui/AppDialog";
import {
  discardActivitySuggestion,
  getActivitySuggestions,
  getTripDetail,
} from "../services/api";

const mockProps = {};
const mockTarjetas = {};

function mockModulo(nombre) {
  return {
    __esModule: true,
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
jest.mock("../services/api", () => ({
  discardActivitySuggestion: jest.fn(),
  getActivitySuggestions: jest.fn(),
  getTripDetail: jest.fn(),
}));
jest.mock("../components/ui/AppDialog", () => ({ __esModule: true, appAlert: jest.fn() }));
jest.mock("../components/ui/ScreenHeader", () => {
  const { Pressable, Text } = require("react-native");
  return {
    __esModule: true,
    default: ({ subtitle, onBack }) => (
      <Pressable onPress={onBack} testID="volver">
        <Text>{subtitle}</Text>
      </Pressable>
    ),
  };
});
jest.mock("../components/trip/SuggestionCompactCard", () => {
  const { Text } = require("react-native");
  return {
    __esModule: true,
    default: (props) => {
      mockTarjetas[props.sugerencia.IdSugerenciaActividad] = props;
      return <Text>{props.sugerencia.Nombre}</Text>;
    },
  };
});
jest.mock("../components/trip/AcceptSuggestionModal", () => mockModulo("AcceptSuggestionModal"));
jest.mock("../screens/ActivitySuggestionsScreen", () => mockModulo("ActivitySuggestionsScreen"));
jest.mock("../screens/ProposeSuggestionsVoteScreen", () =>
  mockModulo("ProposeSuggestionsVoteScreen")
);

const navigation = {
  getState: jest.fn(),
  goBack: jest.fn(),
  navigate: jest.fn(),
  replace: jest.fn(),
  setParams: jest.fn(),
};

const dia = {
  dayId: 11,
  dayIndex: 1,
  fechaRaw: "2099-12-01",
  dayDateText: "Martes 01",
  actividades: [],
};

function sugerencia(id, Nombre, HoraInicio, HoraFin, cambios = {}) {
  return {
    IdSugerenciaActividad: id,
    IdDiaCronograma: 11,
    Nombre,
    HoraInicio,
    HoraFin,
    FranjaInicio: "09:00:00",
    FranjaFin: "13:00:00",
    Estado: "pendiente",
    ...cambios,
  };
}

const museo = sugerencia(1, "Museo", "10:00:00", "11:00:00");
const parque = sugerencia(2, "Parque", "10:30:00", "12:00:00");
const cine = sugerencia(3, "Cine", "15:00:00", "16:00:00");
const aviso = (titulo) => appAlert.mock.calls.filter(([texto]) => texto === titulo).at(-1);

async function ejecutar(accion) {
  await act(async () => {
    await accion();
  });
}

async function tocar(titulo, boton) {
  const opcion = aviso(titulo)[2].find(({ text }) => text === boton);
  await ejecutar(() => opcion.onPress());
}

function abrir(params = {}) {
  return render(
    <DaySuggestionsScreen
      navigation={navigation}
      route={{
        params: {
          tripId: 5,
          dayId: 11,
          tripTitle: "Vacaciones",
          canPropose: true,
          dia,
          ...params,
        },
      }}
    />
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  Object.keys(mockProps).forEach((clave) => delete mockProps[clave]);
  Object.keys(mockTarjetas).forEach((clave) => delete mockTarjetas[clave]);
  navigation.getState.mockReturnValue(undefined);
  getActivitySuggestions.mockReset();
  getActivitySuggestions.mockResolvedValue([cine, parque, museo]);
  getTripDetail.mockReset();
  getTripDetail.mockResolvedValue(null);
  discardActivitySuggestion.mockReset();
  discardActivitySuggestion.mockResolvedValue(undefined);
});

describe("carga de las sugerencias del día", () => {
  test("muestra solo las del día y guarda los identificadores en la navegación", async () => {
    getActivitySuggestions.mockResolvedValue([
      cine,
      parque,
      museo,
      sugerencia(4, "Otro día", "10:00:00", "11:00:00", { IdDiaCronograma: 12 }),
    ]);
    const utils = await abrir();
    expect(await utils.findByText("3 sugerencias")).toBeTruthy();
    expect(utils.getByText("3 pendientes")).toBeTruthy();
    expect(utils.getByText("Día 1 · Martes 01 · Vacaciones")).toBeTruthy();
    expect(utils.queryByText("Otro día")).toBeNull();
    expect(navigation.setParams).toHaveBeenCalledWith({
      trip: undefined,
      dia: undefined,
      tripId: 5,
      dayId: 11,
    });
  });

  test("recupera el día desde el viaje si no lo recibe", async () => {
    getTripDetail.mockResolvedValue({
      title: "Mendoza",
      cronograma: [
        {
          id: 11,
          indiceDia: 1,
          fecha: "2099-12-01",
          actividades: [
            {
              idActividad: 100,
              nombre: "Desayuno",
              horaInicio: "09:00:00",
              horaFin: "10:00:00",
            },
          ],
        },
      ],
    });
    const utils = await abrir({ dia: undefined, tripTitle: undefined });
    expect(await utils.findByText(/^Día 1 · .* · Mendoza$/)).toBeTruthy();
    expect(mockProps.ActivitySuggestionsScreen.dias[0].actividades[0]).toMatchObject({
      id: 100,
      title: "Desayuno",
      time: "09:00 - 10:00",
    });
  });

  test("informa si no puede identificar el día", async () => {
    const utils = await abrir({ tripId: "abc", dayId: undefined, dia: undefined });
    expect(await utils.findByText(/No se encontró el día/)).toBeTruthy();
    expect(getActivitySuggestions).not.toHaveBeenCalled();
  });

  test("permite reintentar después de un error", async () => {
    getActivitySuggestions.mockRejectedValueOnce(new Error("Sin servicio"));
    const utils = await abrir();
    expect(await utils.findByText("Sin servicio")).toBeTruthy();
    await fireEvent.press(utils.getByText("Reintentar"));
    expect(await utils.findByText("Museo")).toBeTruthy();
  });

  test("un día sin sugerencias permite volver", async () => {
    getActivitySuggestions.mockResolvedValue([]);
    const utils = await abrir();
    expect(await utils.findByText("Este día no tiene sugerencias")).toBeTruthy();
    await fireEvent.press(utils.getByText("Volver al itinerario"));
    expect(navigation.goBack).toHaveBeenCalled();
  });

  test("vuelve al viaje aunque haya llegado desde otra pantalla", async () => {
    navigation.getState.mockReturnValue({
      index: 1,
      routes: [{ name: "Inicio" }, { name: "SugerenciasDia" }],
    });
    const utils = await abrir();
    await fireEvent.press(utils.getByTestId("volver"));
    expect(navigation.replace).toHaveBeenCalledWith("TripDetail", { tripId: 5 });
    expect(navigation.goBack).not.toHaveBeenCalled();
  });
});

describe("gestión de las sugerencias", () => {
  test("expande y contrae una sugerencia", async () => {
    const utils = await abrir();
    await utils.findByText("Museo");
    await ejecutar(() => mockTarjetas[1].onPress());
    expect(mockTarjetas[1].expandida).toBe(true);
    await ejecutar(() => mockTarjetas[1].onPress());
    expect(mockTarjetas[1].expandida).toBe(false);
  });

  test("descarta una sugerencia y busca otras para la misma franja", async () => {
    const utils = await abrir();
    await utils.findByText("Museo");
    await ejecutar(() => mockTarjetas[1].onDescartar(museo));
    expect(discardActivitySuggestion).not.toHaveBeenCalled();
    await tocar("¿Descartar sugerencia?", "Descartar");
    expect(discardActivitySuggestion).toHaveBeenCalledWith(5, 1);
    expect(utils.queryByText("Museo")).toBeNull();

    await tocar("Sugerencia descartada", "Buscar otras opciones");
    expect(mockProps.ActivitySuggestionsScreen).toMatchObject({
      visible: true,
      initialDayId: 11,
      initialFranja: { inicio: "09:00", fin: "13:00" },
    });
  });

  test("permite regenerar después de descartar la última", async () => {
    getActivitySuggestions.mockResolvedValue([museo]);
    const utils = await abrir();
    await utils.findByText("Museo");
    await ejecutar(() => mockTarjetas[1].onDescartar(museo));
    await tocar("¿Descartar sugerencia?", "Descartar");
    await fireEvent.press(await utils.findByTestId("regenerar-sugerencias-vacio"));
    expect(mockProps.ActivitySuggestionsScreen.visible).toBe(true);
  });

  test("conserva la sugerencia si no se pudo descartar", async () => {
    discardActivitySuggestion.mockRejectedValue(new Error("Está en votación"));
    const utils = await abrir();
    await utils.findByText("Museo");
    await ejecutar(() => mockTarjetas[1].onDescartar(museo));
    await tocar("¿Descartar sugerencia?", "Descartar");
    expect(aviso("No se pudo descartar")[1]).toBe("Está en votación");
    expect(utils.getByText("Museo")).toBeTruthy();
    expect(getActivitySuggestions).toHaveBeenCalledTimes(2);
  });

  test("quita una sugerencia después de aceptarla", async () => {
    const utils = await abrir();
    await utils.findByText("Museo");
    await ejecutar(() => mockTarjetas[1].onAceptar(museo));
    expect(mockProps.AcceptSuggestionModal).toMatchObject({
      visible: true,
      sugerencia: museo,
    });
    await ejecutar(() =>
      mockProps.AcceptSuggestionModal.onAceptada({ Mensaje: "Museo agregado" })
    );
    expect(utils.queryByText("Museo")).toBeNull();
    expect(aviso("Actividad agregada")[1]).toBe("Museo agregado");
  });

  test("sin permisos solo permite consultar", async () => {
    const utils = await abrir({ canPropose: false });
    await utils.findByText("Museo");
    expect(mockTarjetas[1].onDescartar).toBeUndefined();
    expect(mockTarjetas[1].onAceptar).toBeUndefined();
    expect(utils.queryByTestId("proponer-votacion")).toBeNull();
    expect(utils.queryByTestId("regenerar-sugerencias")).toBeNull();
  });

  test("regenera las sugerencias o vuelve para crear una actividad", async () => {
    const utils = await abrir();
    await fireEvent.press(await utils.findByTestId("regenerar-sugerencias"));
    expect(mockProps.ActivitySuggestionsScreen.visible).toBe(true);

    getActivitySuggestions.mockResolvedValue([parque]);
    await ejecutar(() => mockProps.ActivitySuggestionsScreen.onGenerado());
    await waitFor(() => expect(utils.queryByText("Museo")).toBeNull());

    await ejecutar(() => mockProps.ActivitySuggestionsScreen.onCrearManual());
    expect(mockProps.ActivitySuggestionsScreen.visible).toBe(false);
    expect(navigation.goBack).toHaveBeenCalled();
  });
});

describe("propuesta a votación", () => {
  test("elige sugerencias que se superponen y crea la votación", async () => {
    const utils = await abrir();
    await fireEvent.press(await utils.findByTestId("proponer-votacion"));
    await ejecutar(() => mockTarjetas[1].onPress());
    expect(mockTarjetas[2].bloqueada).toBe(false);
    expect(mockTarjetas[3].bloqueada).toBe(true);

    await ejecutar(() => mockTarjetas[2].onPress());
    expect(utils.getByText("2 de 5 seleccionadas")).toBeTruthy();
    expect(utils.getByText("Votación de 10:00 a 12:00")).toBeTruthy();

    await fireEvent.press(utils.getByTestId("continuar-propuesta-votacion"));
    expect(mockProps.ProposeSuggestionsVoteScreen).toMatchObject({
      visible: true,
      franja: { inicio: "10:00", fin: "12:00" },
      sugerencias: [museo, parque],
    });

    await ejecutar(() => mockProps.ProposeSuggestionsVoteScreen.onCreada());
    expect(mockProps.ProposeSuggestionsVoteScreen.visible).toBe(false);
    await tocar("Votación creada", "Ver votación");
    expect(navigation.navigate).toHaveBeenCalledWith("TripDetail", {
      tripId: 5,
      initialTab: "votar",
      notificationTarget: { origen: "sugerencias-dia" },
    });
  });

  test("no permite elegir más de cinco y permite cancelar", async () => {
    getActivitySuggestions.mockResolvedValue(
      [1, 2, 3, 4, 5, 6].map((id) =>
        sugerencia(id, `Opción ${id}`, "10:00:00", "11:00:00")
      )
    );
    const utils = await abrir();
    await fireEvent.press(await utils.findByTestId("proponer-votacion"));
    for (const id of [1, 2, 3, 4, 5, 6]) {
      await ejecutar(() => mockTarjetas[id].onPress());
    }
    expect(utils.getByText("5 de 5 seleccionadas")).toBeTruthy();
    expect(utils.getByText("Podés proponer hasta 5 sugerencias.")).toBeTruthy();

    await ejecutar(() => mockTarjetas[1].onPress());
    expect(utils.getByText("4 de 5 seleccionadas")).toBeTruthy();
    await fireEvent.press(utils.getByText("Cancelar"));
    expect(utils.queryByText("4 de 5 seleccionadas")).toBeNull();
  });
});