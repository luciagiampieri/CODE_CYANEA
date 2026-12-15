import { NavigationContext } from "@react-navigation/native";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { Linking } from "react-native";

import ActivitySuggestionCard from "../components/trip/ActivitySuggestionCard";
import DaySuggestionsSection from "../components/trip/DaySuggestionsSection";
import { getActivitySuggestionPhotoSource } from "../services/api";

jest.mock("../services/api", () => ({ getActivitySuggestionPhotoSource: jest.fn() }));

const sugerencia = {
  IdSugerenciaActividad: 1,
  IdViaje: 5,
  Nombre: "Visita guiada",
  Descripcion: "Recorrido por la muestra",
  LugarNombre: "Museo",
  LugarDireccion: "Calle 1",
  HoraInicio: "10:00:00",
  HoraFin: "11:30:00",
  CostoEstimadoARS: "0",
  Motivo: "Les gusta el arte",
  Estado: "pendiente",
  GooglePlaceId: "google:abc/1",
  SitioWebUrl: "https://museo.test",
  TieneFoto: false,
};

const abrirTarjeta = (cambios = {}) =>
  render(<ActivitySuggestionCard sugerencia={{ ...sugerencia, ...cambios }} />);

beforeEach(() => {
  jest.clearAllMocks();
  getActivitySuggestionPhotoSource.mockReset();
});

describe("tarjeta de una sugerencia", () => {
  test("muestra los datos de la actividad", async () => {
    const utils = await abrirTarjeta();
    ["Visita guiada", "Museo", "Calle 1", "Les gusta el arte", "Gratis"].forEach((texto) =>
      expect(utils.getByText(texto)).toBeTruthy()
    );
    expect(utils.getByText("10:00 – 11:30")).toBeTruthy();
    expect(getActivitySuggestionPhotoSource).not.toHaveBeenCalled();
  });

  test("muestra el costo por persona", async () => {
    const utils = await abrirTarjeta({ CostoEstimadoARS: "25000.4" });
    expect(utils.getByText("ARS $ 25.000 por persona (estimado)")).toBeTruthy();
  });

  test.each([
    ["en_votacion", "En votación"],
    ["aceptada", "Aceptada"],
    ["vencida", "Vencida"],
    [null, "Pendiente"],
  ])("muestra el estado %s", async (Estado, texto) => {
    const utils = await abrirTarjeta({ Estado });
    expect(utils.getByText(texto)).toBeTruthy();
  });

  test("abre el mapa y el sitio web", async () => {
    const abrirUrl = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
    const utils = await abrirTarjeta();
    await fireEvent.press(utils.getByTestId("suggestion-maps-1"));
    expect(abrirUrl).toHaveBeenCalledWith(
      "https://www.google.com/maps/search/?api=1&query=Museo&query_place_id=abc%2F1"
    );
    abrirUrl.mockRejectedValueOnce(new Error("sin navegador"));
    await fireEvent.press(utils.getByTestId("suggestion-web-1"));
    expect(abrirUrl).toHaveBeenLastCalledWith("https://museo.test");
    expect(utils.getByText("Visita guiada")).toBeTruthy();
  });

  test("no ofrece un enlace inseguro", async () => {
    const utils = await abrirTarjeta({ SitioWebUrl: "javascript:alert(1)" });
    expect(utils.queryByTestId("suggestion-web-1")).toBeNull();
  });

  test("carga la foto y libera el recurso al cerrar", async () => {
    const original = URL.revokeObjectURL;
    URL.revokeObjectURL = jest.fn();
    try {
      getActivitySuggestionPhotoSource.mockResolvedValue({ uri: "blob:foto" });
      const utils = await abrirTarjeta({ TieneFoto: true });
      expect((await utils.findByLabelText("Foto de Museo")).props.source).toEqual({
        uri: "blob:foto",
      });
      expect(getActivitySuggestionPhotoSource).toHaveBeenCalledWith(5, 1);
      await utils.unmount();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:foto");
    } finally {
      URL.revokeObjectURL = original;
    }
  });

  test("oculta una foto que no se puede mostrar", async () => {
    getActivitySuggestionPhotoSource.mockResolvedValue({ uri: "https://foto.test/1" });
    const utils = await abrirTarjeta({ TieneFoto: true });
    await fireEvent(await utils.findByLabelText("Foto de Museo"), "error");
    await waitFor(() => expect(utils.queryByLabelText("Foto de Museo")).toBeNull());
  });

  test("mantiene la tarjeta si falla la carga de la foto", async () => {
    getActivitySuggestionPhotoSource.mockRejectedValue(new Error("sin servicio"));
    const utils = await abrirTarjeta({ TieneFoto: true });
    expect(utils.getByText("Visita guiada")).toBeTruthy();
    expect(utils.queryByLabelText("Foto de Museo")).toBeNull();
  });
});

describe("acceso a las sugerencias del día", () => {
  const dia = {
    dayId: 11,
    dayIndex: 1,
    fechaRaw: "2099-12-01",
    dayDateText: "Martes 01",
  };

  function abrirSeccion(estados, navigation = null) {
    return render(
      <NavigationContext.Provider value={navigation}>
        <DaySuggestionsSection
          canPropose
          dia={dia}
          sugerencias={estados.map((Estado) => ({ Estado }))}
          tripId={5}
          tripTitle="Vacaciones"
        />
      </NavigationContext.Provider>
    );
  }

  test.each([
    [["pendiente"], "1 pendiente"],
    [["pendiente", "pendiente"], "2 pendientes"],
    [["pendiente", "en_votacion"], "1 pendiente · 1 en votación"],
  ])("resume las sugerencias", async (estados, texto) => {
    const utils = await abrirSeccion(estados);
    expect(utils.getByText(texto)).toBeTruthy();
  });

  test("no aparece si no hay sugerencias", async () => {
    const utils = await abrirSeccion([]);
    expect(utils.queryByText("Sugerencias del asistente")).toBeNull();
  });

  test("abre la pantalla con los datos del día", async () => {
    const navigation = { navigate: jest.fn() };
    const utils = await abrirSeccion(["pendiente"], navigation);
    await fireEvent.press(utils.getByTestId("sugerencias-dia-11"));
    expect(navigation.navigate).toHaveBeenCalledWith("SugerenciasDia", {
      tripId: 5,
      dayId: 11,
      tripTitle: "Vacaciones",
      canPropose: true,
      dia: { ...dia, actividades: [] },
    });
  });

  test("no falla si se toca sin navegación disponible", async () => {
    const utils = await abrirSeccion(["pendiente"]);
    await fireEvent.press(utils.getByTestId("sugerencias-dia-11"));
    expect(utils.getByText("Sugerencias del asistente")).toBeTruthy();
  });
});