import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { Platform } from "react-native";

import LoginScreen from "../screens/LoginScreen";
import { loginUser, loginWithFacebook, loginWithGoogle } from "../services/api";

const mockLogin = jest.fn();
const mockRedirect = jest.fn();
const mockAuth = { pendingInvitation: null };
const mockGoogle = { request: {}, response: null, prompt: jest.fn(), config: null };
const mockFacebook = { request: {}, response: null, prompt: jest.fn() };

jest.mock("../services/api", () => ({
  loginUser: jest.fn(),
  loginWithFacebook: jest.fn(),
  loginWithGoogle: jest.fn(),
}));

jest.mock("../context/AuthContext", () => ({
  useAuth: () => ({ login: mockLogin, pendingInvitation: mockAuth.pendingInvitation }),
}));

jest.mock("expo-auth-session/providers/google", () => ({
  useIdTokenAuthRequest: (config) => {
    mockGoogle.config = config;
    return [mockGoogle.request, mockGoogle.response, mockGoogle.prompt];
  },
}));

jest.mock("expo-auth-session", () => ({
  useAuthRequest: () => [mockFacebook.request, mockFacebook.response, mockFacebook.prompt],
  ResponseType: { Token: "token" },
  makeRedirectUri: (opciones) => mockRedirect(opciones),
}));

jest.mock("expo-web-browser", () => ({ maybeCompleteAuthSession: jest.fn() }));

const VARIABLES = {
  EXPO_PUBLIC_GOOGLE_AUTH_ENABLED: "true",
  EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: "web.apps.googleusercontent.com",
  EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: "ios.apps.googleusercontent.com",
  EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID: "123-abc.apps.googleusercontent.com",
  EXPO_PUBLIC_FACEBOOK_APP_ID: "facebook-app",
};
const valoresOriginales = Object.fromEntries(
  Object.keys(VARIABLES).map((nombre) => [nombre, process.env[nombre]])
);
const sistemaOriginal = Platform.OS;
const navigation = { navigate: jest.fn() };

const PROVEEDORES = [
  {
    nombre: "Google",
    estado: mockGoogle,
    api: loginWithGoogle,
    variable: "EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID",
    ruta: "GoogleRegister",
    campoToken: "idToken",
    enParametros: (token) => ({ type: "success", params: { id_token: token } }),
    enAutenticacion: (token) => ({
      type: "success",
      params: {},
      authentication: { idToken: token },
    }),
  },
  {
    nombre: "Facebook",
    estado: mockFacebook,
    api: loginWithFacebook,
    variable: "EXPO_PUBLIC_FACEBOOK_APP_ID",
    ruta: "FacebookRegister",
    campoToken: "accessToken",
    enParametros: (token) => ({ type: "success", params: { access_token: token } }),
    enAutenticacion: (token) => ({
      type: "success",
      params: {},
      authentication: { accessToken: token },
    }),
  },
];

function pantalla() {
  return <LoginScreen navigation={navigation} />;
}

async function responder(utils, estado, respuesta) {
  estado.response = respuesta;
  await utils.rerender(pantalla());
}

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(process.env, VARIABLES);
  Platform.OS = "ios";
  mockAuth.pendingInvitation = null;
  [mockGoogle, mockFacebook].forEach((estado) => {
    estado.request = {};
    estado.response = null;
    estado.prompt.mockReset();
    estado.prompt.mockResolvedValue({});
  });
  mockRedirect.mockReset();
  mockRedirect.mockReturnValue("https://redirect.example");
  mockLogin.mockReset();
  mockLogin.mockResolvedValue();
  loginUser.mockReset();
  loginWithGoogle.mockReset();
  loginWithFacebook.mockReset();
});

afterAll(() => {
  Platform.OS = sistemaOriginal;
  Object.entries(valoresOriginales).forEach(([nombre, valor]) => {
    if (valor === undefined) delete process.env[nombre];
    else process.env[nombre] = valor;
  });
});

describe.each(PROVEEDORES)("ingresar con $nombre", (proveedor) => {
  const { nombre, estado, api, variable, ruta, campoToken, enParametros, enAutenticacion } =
    proveedor;

  it("informa si falta la configuración", async () => {
    delete process.env[variable];
    const utils = await render(pantalla());
    await fireEvent.press(utils.getByText(nombre));
    expect(
      utils.getByText(`Falta configurar el acceso con ${nombre} para este entorno.`)
    ).toBeTruthy();
    expect(estado.prompt).not.toHaveBeenCalled();
  });

  it("informa si todavía no está listo", async () => {
    estado.request = null;
    const utils = await render(pantalla());
    await fireEvent.press(utils.getByText(nombre));
    expect(
      utils.getByText(`${nombre} todavía no esta listo para iniciar sesión.`)
    ).toBeTruthy();
    expect(estado.prompt).not.toHaveBeenCalled();
  });

  it("informa si no puede abrir el ingreso", async () => {
    estado.prompt.mockRejectedValue(new Error("bloqueado"));
    const utils = await render(pantalla());
    await fireEvent.press(utils.getByText(nombre));
    expect(await utils.findByText(`No se pudo iniciar el flujo de ${nombre}.`)).toBeTruthy();
  });

  it("no abre dos ingresos a la vez", async () => {
    const utils = await render(pantalla());
    await fireEvent.press(utils.getByText(nombre));
    await fireEvent.press(utils.getByText(nombre));
    expect(estado.prompt).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["los parámetros", enParametros],
    ["la autenticación", enAutenticacion],
  ])("inicia sesión con el token recibido en %s", async (_origen, crearRespuesta) => {
    api.mockResolvedValue({ requiereRegistro: false, access_token: "token-cyanea" });
    const utils = await render(pantalla());
    await responder(utils, estado, crearRespuesta("token-social"));

    await waitFor(() => expect(mockLogin).toHaveBeenCalledWith("token-cyanea"));
    expect(api).toHaveBeenCalledWith("token-social");
    expect(navigation.navigate).not.toHaveBeenCalled();
  });

  it("lleva al registro a un usuario nuevo con sus datos", async () => {
    const datos = {
      nombre: "Ana",
      apellido: "López",
      email: "ana@mail.com",
      fotoUrl: "https://foto.test/ana.jpg",
    };
    api.mockResolvedValue({ requiereRegistro: true, ...datos });
    const utils = await render(pantalla());
    await responder(utils, estado, enParametros("token-social"));

    await waitFor(() =>
      expect(navigation.navigate).toHaveBeenCalledWith(ruta, {
        [campoToken]: "token-social",
        ...datos,
      })
    );
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it("informa si la respuesta no trae un token", async () => {
    const utils = await render(pantalla());
    await responder(utils, estado, { type: "success", params: {} });
    expect(utils.getByText(`${nombre} no devolvio un token válido.`)).toBeTruthy();
    expect(api).not.toHaveBeenCalled();
  });

  it.each([
    [new Error("La cuenta está suspendida."), "La cuenta está suspendida."],
    [{}, `No se pudo iniciar sesión con ${nombre}.`],
  ])("informa si el servidor rechaza el ingreso", async (error, mensaje) => {
    api.mockRejectedValue(error);
    const utils = await render(pantalla());
    await responder(utils, estado, enParametros("token-social"));
    expect(await utils.findByText(mensaje)).toBeTruthy();
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it("no muestra un error si se cierra la ventana", async () => {
    const utils = await render(pantalla());
    await responder(utils, estado, { type: "dismiss" });
    expect(
      utils.queryByText(`Se canceló o falló el inicio de sesión con ${nombre}.`)
    ).toBeNull();
  });

  it("no repite la respuesta anterior en un segundo intento", async () => {
    const mensaje = `Se canceló o falló el inicio de sesión con ${nombre}.`;
    const utils = await render(pantalla());
    await responder(utils, estado, { type: "cancel" });
    expect(utils.getByText(mensaje)).toBeTruthy();

    await fireEvent.press(utils.getByText(nombre));
    expect(estado.prompt).toHaveBeenCalledTimes(1);
    expect(utils.queryByText(mensaje)).toBeNull();

    await responder(utils, estado, { type: "cancel" });
    expect(utils.getByText(mensaje)).toBeTruthy();
    await fireEvent.press(utils.getByText(nombre));
    expect(estado.prompt).toHaveBeenCalledTimes(2);
  });

  it("procesa una sola vez la misma respuesta", async () => {
    api.mockResolvedValue({ requiereRegistro: false, access_token: "token-cyanea" });
    const utils = await render(pantalla());
    await responder(utils, estado, enParametros("token-social"));
    await utils.rerender(pantalla());
    await waitFor(() => expect(mockLogin).toHaveBeenCalledTimes(1));
    expect(api).toHaveBeenCalledTimes(1);
  });

  it("no escribe el token en la consola", async () => {
    const logSpy = jest.spyOn(console, "log").mockImplementation(() => {});
    try {
      api.mockResolvedValue({ requiereRegistro: false, access_token: "token-cyanea" });
      const utils = await render(pantalla());
      await responder(utils, estado, enParametros("token-social-secreto"));
      await waitFor(() => expect(mockLogin).toHaveBeenCalled());
      expect(JSON.stringify(logSpy.mock.calls)).not.toContain("token-social");
    } finally {
      logSpy.mockRestore();
    }
  });
});

describe("configuración de Google", () => {
  it("se puede desactivar", async () => {
    process.env.EXPO_PUBLIC_GOOGLE_AUTH_ENABLED = "false";
    const utils = await render(pantalla());
    await fireEvent.press(utils.getByText("Google"));
    expect(
      utils.getByText("Falta configurar el acceso con Google para este entorno.")
    ).toBeTruthy();
  });

  it("usa la dirección de retorno propia en Android", async () => {
    Platform.OS = "android";
    await render(pantalla());
    expect(mockRedirect).toHaveBeenCalledWith({
      native: "com.googleusercontent.apps.123-abc:/oauth2redirect",
    });
    expect(mockGoogle.config.redirectUri).toBe("https://redirect.example");
  });

  it("no define una dirección de retorno si falta el identificador de Android", async () => {
    Platform.OS = "android";
    delete process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID;
    await render(pantalla());
    expect(mockGoogle.config.redirectUri).toBeUndefined();
  });
});

describe("otras opciones del login", () => {
  it("abre la recuperación de contraseña", async () => {
    const utils = await render(pantalla());
    await fireEvent.press(utils.getByText("¿Olvidaste tu contraseña?"));
    expect(navigation.navigate).toHaveBeenCalledWith("ForgotPassword");
  });

  it("informa que hay una invitación pendiente", async () => {
    mockAuth.pendingInvitation = "invitacion";
    const utils = await render(pantalla());
    expect(
      utils.getByText(
        "Iniciá sesión o creá una cuenta para continuar con la invitación al viaje."
      )
    ).toBeTruthy();
  });

  it("muestra un mensaje de respaldo si el error no tiene detalle", async () => {
    loginUser.mockRejectedValue(new Error());
    const utils = await render(pantalla());
    await fireEvent.changeText(utils.getByTestId("login-email-input"), "ana@mail.com");
    await fireEvent.changeText(utils.getByTestId("login-password-input"), "secreta123");
    await fireEvent.press(utils.getByText("Entrar"));
    expect(await utils.findByText("Error al iniciar sesión.")).toBeTruthy();
  });
});