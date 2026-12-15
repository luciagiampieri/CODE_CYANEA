import { act, fireEvent, render, waitFor } from "@testing-library/react-native";

import PrivacyPreferencesScreen from "../screens/PrivacyPreferencesScreen";
import { getPrivacySettings, updatePrivacySettings } from "../services/api";

jest.mock("@expo/vector-icons", () => ({ FontAwesome6: () => null }));

jest.mock("../services/api", () => ({
  getPrivacySettings: jest.fn(),
  updatePrivacySettings: jest.fn(),
}));

jest.mock("../hooks/useResponsive", () => ({
  __esModule: true,
  default: () => ({ isDesktop: false }),
}));

jest.mock("../components/layout/ScreenContainer", () => {
  const { View } = require("react-native");
  return { __esModule: true, default: ({ children }) => <View>{children}</View> };
});

jest.mock("../components/ui/ScreenHeader", () => {
  const { Pressable, Text } = require("react-native");
  return {
    __esModule: true,
    default: ({ title, onBack, backTestID }) => (
      <Pressable testID={backTestID} onPress={onBack}>
        <Text>{title}</Text>
      </Pressable>
    ),
  };
});

jest.mock("../components/ui/PrimaryButton", () => {
  const { Pressable, Text } = require("react-native");
  return {
    __esModule: true,
    default: ({ label, loading, onPress, testID }) => (
      <Pressable testID={testID} disabled={loading} onPress={() => { onPress?.(); }}>
        <Text>{label}</Text>
      </Pressable>
    ),
  };
});

const PREFERENCIAS = {
  visibilidadNombre: "participantes",
  visibilidadEmail: "privado",
  visibilidadFotoPerfil: "participantes",
  permiteBusquedaPorUsuario: true,
};

async function renderCargada() {
  const navigation = { goBack: jest.fn() };
  const utils = await render(<PrivacyPreferencesScreen navigation={navigation} />);
  await utils.findByTestId("privacy-save-button");
  return { ...utils, navigation };
}

async function elegir(utils, campo, valor) {
  await fireEvent.press(utils.getByTestId(`privacy-option-${campo}-${valor}`));
}

async function guardar(utils) {
  await fireEvent.press(utils.getByTestId("privacy-save-button"));
}

beforeEach(() => {
  getPrivacySettings.mockReset();
  updatePrivacySettings.mockReset();
  getPrivacySettings.mockResolvedValue({ ...PREFERENCIAS, email: "ana@mail.com" });
  updatePrivacySettings.mockImplementation(async (datos) => ({ ...datos, message: "Guardado." }));
});

describe("cargar las preferencias de privacidad", () => {
  it("muestra las opciones guardadas", async () => {
    const utils = await renderCargada();
    expect(
      utils.getByTestId("privacy-option-visibilidadNombre-participantes")
    ).toBeSelected();
    expect(utils.getByTestId("privacy-option-visibilidadEmail-privado")).toBeSelected();
    expect(
      utils.getByTestId("privacy-option-visibilidadEmail-participantes")
    ).not.toBeSelected();
    expect(utils.getByText("Si es privado, nadie más ve tu correo.")).toBeTruthy();
    expect(
      utils.queryByText("Si es privado, los demás ven tu nombre de usuario.")
    ).toBeNull();
    expect(utils.getByTestId("privacy-search-switch").props.value).toBe(true);
  });

  it.each([
    [new Error("Sin conexión."), "Sin conexión."],
    [{}, "No se pudieron cargar tus preferencias de privacidad."],
  ])("informa si no puede cargarlas", async (error, mensaje) => {
    getPrivacySettings.mockRejectedValue(error);
    const utils = await render(<PrivacyPreferencesScreen navigation={{ goBack: jest.fn() }} />);
    expect(await utils.findByText(mensaje)).toBeTruthy();
    expect(utils.queryByTestId("privacy-save-button")).toBeNull();
  });

  it("vuelve a la pantalla anterior", async () => {
    const utils = await renderCargada();
    await fireEvent.press(utils.getByTestId("privacy-prefs-back-button"));
    expect(utils.navigation.goBack).toHaveBeenCalledTimes(1);
  });
});

describe("guardar las preferencias de privacidad", () => {
  it("no guarda si no hay cambios o si se deshacen", async () => {
    const utils = await renderCargada();
    await guardar(utils);
    await elegir(utils, "visibilidadNombre", "privado");
    await elegir(utils, "visibilidadNombre", "participantes");
    await guardar(utils);
    expect(updatePrivacySettings).not.toHaveBeenCalled();
  });

  it("guarda solo las preferencias y confirma el cambio", async () => {
    const utils = await renderCargada();
    await elegir(utils, "visibilidadNombre", "privado");
    await fireEvent(utils.getByTestId("privacy-search-switch"), "valueChange", false);
    await guardar(utils);

    expect(await utils.findByTestId("privacy-success-message")).toBeTruthy();
    expect(utils.getByText("Guardado.")).toBeTruthy();
    expect(updatePrivacySettings).toHaveBeenCalledWith({
      ...PREFERENCIAS,
      visibilidadNombre: "privado",
      permiteBusquedaPorUsuario: false,
    });

    await guardar(utils);
    expect(updatePrivacySettings).toHaveBeenCalledTimes(1);
  });

  it("usa un mensaje de respaldo y lo borra al hacer otro cambio", async () => {
    updatePrivacySettings.mockImplementation(async (datos) => datos);
    const utils = await renderCargada();
    await elegir(utils, "visibilidadFotoPerfil", "privado");
    await guardar(utils);
    expect(
      await utils.findByText("Tu información de privacidad se actualizó correctamente.")
    ).toBeTruthy();

    await elegir(utils, "visibilidadEmail", "participantes");
    expect(utils.queryByTestId("privacy-success-message")).toBeNull();
  });

  it.each([
    [new Error("Sin conexión."), "Sin conexión."],
    [{}, "No se pudieron guardar los cambios. Intentá nuevamente."],
  ])("conserva los cambios si falla y permite reintentar", async (error, mensaje) => {
    updatePrivacySettings.mockRejectedValueOnce(error);
    const utils = await renderCargada();
    await elegir(utils, "visibilidadNombre", "privado");
    await guardar(utils);

    expect(await utils.findByTestId("privacy-error-message")).toBeTruthy();
    expect(utils.getByText(mensaje)).toBeTruthy();
    expect(utils.getByTestId("privacy-option-visibilidadNombre-privado")).toBeSelected();

    await guardar(utils);
    expect(await utils.findByTestId("privacy-success-message")).toBeTruthy();
    expect(updatePrivacySettings).toHaveBeenCalledTimes(2);
  });

  it("bloquea los cambios mientras guarda", async () => {
    let terminar;
    updatePrivacySettings.mockReturnValue(
      new Promise((resolve) => {
        terminar = resolve;
      })
    );
    const utils = await renderCargada();
    await elegir(utils, "visibilidadNombre", "privado");
    await guardar(utils);
    await elegir(utils, "visibilidadNombre", "participantes");
    await guardar(utils);

    expect(utils.getByTestId("privacy-option-visibilidadNombre-privado")).toBeSelected();
    expect(updatePrivacySettings).toHaveBeenCalledTimes(1);

    await act(async () => terminar({ ...PREFERENCIAS, visibilidadNombre: "privado" }));
    await waitFor(() => expect(utils.getByTestId("privacy-success-message")).toBeTruthy());
  });
});