const mockPlatform = { OS: "ios" };
const mockConstants = {};
const mockCargarNotificaciones = jest.fn();
const mockNotifications = {
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
  AndroidImportance: { DEFAULT: 3 },
};

jest.mock("react-native", () => ({ Platform: mockPlatform }));
jest.mock("expo-constants", () => ({ __esModule: true, default: mockConstants }));
jest.mock("../services/cargarNotificaciones", () => ({
  cargarNotificaciones: mockCargarNotificaciones,
}));

const {
  configureForegroundNotifications,
  getExpoPushTokenForDevice,
  getPushAvailabilityReason,
} = require("../services/pushNotifications");

const ERRORES_FIREBASE = [
  "Default FirebaseApp is not initialized",
  "Firebase Messaging no disponible",
  "Falta googleServicesFile",
];

beforeEach(() => {
  jest.resetAllMocks();
  mockPlatform.OS = "ios";
  Object.assign(mockConstants, {
    appOwnership: null,
    expoConfig: { extra: { eas: { projectId: "proyecto-1" } } },
    easConfig: undefined,
    sessionId: "sesion-1",
  });
  mockCargarNotificaciones.mockResolvedValue(mockNotifications);
  mockNotifications.getPermissionsAsync.mockResolvedValue({ status: "granted" });
  mockNotifications.getExpoPushTokenAsync.mockResolvedValue({ data: "ExponentPushToken[abc]" });
});

describe("disponibilidad de push", () => {
  it.each([
    ["web", null, "unsupported_platform"],
    ["android", "expo", "expo_go_android"],
    ["android", null, null],
    ["ios", "expo", null],
  ])("en %s con appOwnership %s devuelve %s", (sistema, appOwnership, esperado) => {
    mockPlatform.OS = sistema;
    mockConstants.appOwnership = appOwnership;
    expect(getPushAvailabilityReason()).toBe(esperado);
  });
});

describe("notificaciones en primer plano", () => {
  it("no carga las notificaciones en web", async () => {
    mockPlatform.OS = "web";
    await expect(configureForegroundNotifications()).resolves.toBeNull();
    expect(mockCargarNotificaciones).not.toHaveBeenCalled();
  });

  it("muestra el aviso sin reproducir sonido", async () => {
    await expect(configureForegroundNotifications()).resolves.toBe(mockNotifications);
    const [{ handleNotification }] = mockNotifications.setNotificationHandler.mock.calls[0];
    await expect(handleNotification()).resolves.toEqual({
      shouldPlaySound: false,
      shouldSetBadge: true,
      shouldShowBanner: true,
      shouldShowList: true,
    });
  });
});

describe("token push del dispositivo", () => {
  it("informa el motivo si push no está disponible", async () => {
    mockPlatform.OS = "web";
    await expect(getExpoPushTokenForDevice()).resolves.toEqual({
      token: null,
      reason: "unsupported_platform",
    });
  });

  it("devuelve el token en iOS sin crear un canal", async () => {
    await expect(getExpoPushTokenForDevice()).resolves.toEqual({
      token: "ExponentPushToken[abc]",
      plataforma: "ios",
      dispositivoId: "sesion-1",
    });
    expect(mockNotifications.getExpoPushTokenAsync).toHaveBeenCalledWith({
      projectId: "proyecto-1",
    });
    expect(mockNotifications.setNotificationChannelAsync).not.toHaveBeenCalled();
    expect(mockNotifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it("crea el canal en Android", async () => {
    mockPlatform.OS = "android";
    await expect(getExpoPushTokenForDevice()).resolves.toEqual(
      expect.objectContaining({ plataforma: "android" })
    );
    expect(mockNotifications.setNotificationChannelAsync).toHaveBeenCalledWith("cyanea-trips", {
      name: "Avisos de viajes",
      importance: 3,
    });
  });

  it("pide permiso y obtiene el token si el usuario acepta", async () => {
    mockNotifications.getPermissionsAsync.mockResolvedValue({ status: "undetermined" });
    mockNotifications.requestPermissionsAsync.mockResolvedValue({ status: "granted" });
    await expect(getExpoPushTokenForDevice()).resolves.toEqual(
      expect.objectContaining({ token: "ExponentPushToken[abc]" })
    );
    expect(mockNotifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it("no pide el token si el usuario rechaza el permiso", async () => {
    mockNotifications.getPermissionsAsync.mockResolvedValue({ status: "undetermined" });
    mockNotifications.requestPermissionsAsync.mockResolvedValue({ status: "denied" });
    await expect(getExpoPushTokenForDevice()).resolves.toEqual({
      token: null,
      reason: "permission_denied",
    });
    expect(mockNotifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
  });

  it("usa el projectId de easConfig como respaldo", async () => {
    mockConstants.expoConfig = undefined;
    mockConstants.easConfig = { projectId: "proyecto-eas" };
    await getExpoPushTokenForDevice();
    expect(mockNotifications.getExpoPushTokenAsync).toHaveBeenCalledWith({
      projectId: "proyecto-eas",
    });
  });

  it("informa si falta el projectId", async () => {
    mockConstants.expoConfig = undefined;
    await expect(getExpoPushTokenForDevice()).resolves.toEqual({
      token: null,
      reason: "project_id_missing",
    });
  });

  it("devuelve dispositivoId nulo si no hay sesión", async () => {
    mockConstants.sessionId = undefined;
    await expect(getExpoPushTokenForDevice()).resolves.toEqual(
      expect.objectContaining({ dispositivoId: null })
    );
  });

  it.each(ERRORES_FIREBASE)("reconoce el error de Firebase al configurar: %s", async (mensaje) => {
    mockNotifications.setNotificationHandler.mockImplementation(() => {
      throw new Error(mensaje);
    });
    await expect(getExpoPushTokenForDevice()).resolves.toEqual({
      token: null,
      reason: "firebase_not_configured",
    });
  });

  it.each(ERRORES_FIREBASE)("reconoce el error de Firebase al pedir el token: %s", async (mensaje) => {
    mockNotifications.getExpoPushTokenAsync.mockRejectedValue(new Error(mensaje));
    await expect(getExpoPushTokenForDevice()).resolves.toEqual({
      token: null,
      reason: "firebase_not_configured",
    });
  });

  it("propaga otros errores al configurar", async () => {
    mockCargarNotificaciones.mockRejectedValue(new Error("falla al configurar"));
    await expect(getExpoPushTokenForDevice()).rejects.toThrow("falla al configurar");
  });

  it("propaga otros errores al pedir el token", async () => {
    mockNotifications.getExpoPushTokenAsync.mockRejectedValue("sin red");
    await expect(getExpoPushTokenForDevice()).rejects.toBe("sin red");
  });
});