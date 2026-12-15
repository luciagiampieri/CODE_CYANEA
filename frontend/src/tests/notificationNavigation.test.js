const mockRef = { isReady: jest.fn(), navigate: jest.fn() };
const mockGetTripDetail = jest.fn();
const mockConfigure = jest.fn();
const mockReason = jest.fn();

jest.mock("@react-navigation/native", () => ({
  createNavigationContainerRef: () => mockRef,
}));
jest.mock("../services/api", () => ({ getTripDetail: mockGetTripDetail }));
jest.mock("../services/pushNotifications", () => ({
  configureForegroundNotifications: mockConfigure,
  getPushAvailabilityReason: mockReason,
}));

const DATA = { tripId: 7, eventType: "settlement_updated" };
const TRIP = { id: 7 };
const RESPUESTA = { notification: { request: { content: { data: DATA } } } };
const esperar = () => new Promise((resolve) => setTimeout(resolve, 0));

function crearNotifications(inicial = null) {
  const remove = jest.fn();
  return {
    remove,
    addNotificationResponseReceivedListener: jest.fn(() => ({ remove })),
    getLastNotificationResponseAsync: jest.fn().mockResolvedValue(inicial),
  };
}

let nav;
let warn;

beforeEach(() => {
  jest.resetModules();
  jest.resetAllMocks();
  warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  mockRef.isReady.mockReturnValue(true);
  mockGetTripDetail.mockResolvedValue(TRIP);
  mockReason.mockReturnValue(null);
  nav = require("../services/notificationNavigation");
});

afterEach(() => warn.mockRestore());

describe("abrir una notificación", () => {
  it("carga el viaje y abre la pestaña que corresponde", async () => {
    await expect(nav.openNotificationTarget(DATA)).resolves.toBe(true);

    expect(mockGetTripDetail).toHaveBeenCalledWith(7);
    expect(mockRef.navigate).toHaveBeenCalledWith("TripDetail", {
      trip: TRIP,
      initialTab: "gastos",
      notificationTarget: expect.objectContaining({
        tripId: 7,
        initialTab: "gastos",
        gastosView: "transferencias",
      }),
    });
  });

  it("ignora una notificación sin viaje", async () => {
    await expect(nav.openNotificationTarget({})).resolves.toBe(false);
    expect(mockGetTripDetail).not.toHaveBeenCalled();
    expect(mockRef.navigate).not.toHaveBeenCalled();
  });

  it("propaga el error y no navega si falla la carga del viaje", async () => {
    mockGetTripDetail.mockRejectedValue(new Error("sin acceso"));
    await expect(nav.openNotificationTarget(DATA)).rejects.toThrow("sin acceso");
    expect(mockRef.navigate).not.toHaveBeenCalled();
  });

  it("guarda la notificación hasta que la navegación esté lista y la abre una vez", async () => {
    mockRef.isReady.mockReturnValue(false);
    await expect(nav.openNotificationTarget(DATA)).resolves.toBe(false);
    await expect(nav.flushPendingNotificationNavigation()).resolves.toBe(false);
    expect(mockGetTripDetail).not.toHaveBeenCalled();

    mockRef.isReady.mockReturnValue(true);
    await expect(nav.flushPendingNotificationNavigation()).resolves.toBe(true);
    await expect(nav.flushPendingNotificationNavigation()).resolves.toBe(false);
    expect(mockRef.navigate).toHaveBeenCalledTimes(1);
  });

  it("obtiene los datos de la respuesta y tolera una respuesta vacía", async () => {
    await expect(nav.handleNotificationResponse(RESPUESTA)).resolves.toBe(true);
    await expect(nav.handleNotificationResponse(undefined)).resolves.toBe(false);
    expect(mockRef.navigate).toHaveBeenCalledTimes(1);
  });
});

describe("suscripción a notificaciones", () => {
  it("no configura nada si push no está disponible", () => {
    mockReason.mockReturnValue("unsupported_platform");
    const suscripcion = nav.subscribeNotificationResponses();
    expect(() => suscripcion.remove()).not.toThrow();
    expect(mockConfigure).not.toHaveBeenCalled();
  });

  it("tolera que la configuración no devuelva el módulo", async () => {
    mockConfigure.mockResolvedValue(null);
    const suscripcion = nav.subscribeNotificationResponses();
    await esperar();
    expect(() => suscripcion.remove()).not.toThrow();
    expect(warn).not.toHaveBeenCalled();
  });

  it("no registra el listener si se desuscribe antes de configurar", async () => {
    const notifications = crearNotifications();
    mockConfigure.mockResolvedValue(notifications);
    nav.subscribeNotificationResponses().remove();
    await esperar();
    expect(notifications.addNotificationResponseReceivedListener).not.toHaveBeenCalled();
  });

  it("abre la notificación tocada y se desuscribe", async () => {
    const notifications = crearNotifications();
    mockConfigure.mockResolvedValue(notifications);
    const suscripcion = nav.subscribeNotificationResponses();
    await esperar();
    expect(mockRef.navigate).not.toHaveBeenCalled();

    notifications.addNotificationResponseReceivedListener.mock.calls[0][0](RESPUESTA);
    await esperar();
    expect(mockRef.navigate).toHaveBeenCalledTimes(1);

    suscripcion.remove();
    expect(notifications.remove).toHaveBeenCalledTimes(1);
  });

  it("abre la notificación que inició la app", async () => {
    mockConfigure.mockResolvedValue(crearNotifications(RESPUESTA));
    nav.subscribeNotificationResponses();
    await esperar();
    expect(mockRef.navigate).toHaveBeenCalledTimes(1);
  });

  it("registra el error al abrir una notificación tocada", async () => {
    const error = new Error("red");
    const notifications = crearNotifications();
    mockConfigure.mockResolvedValue(notifications);
    mockGetTripDetail.mockRejectedValue(error);
    nav.subscribeNotificationResponses();
    await esperar();
    notifications.addNotificationResponseReceivedListener.mock.calls[0][0](RESPUESTA);
    await esperar();
    expect(warn).toHaveBeenCalledWith("No se pudo abrir la notificacion", error);
  });

  it("registra el error de la notificación inicial", async () => {
    const error = new Error("inicial");
    const notifications = crearNotifications();
    notifications.getLastNotificationResponseAsync.mockRejectedValue(error);
    mockConfigure.mockResolvedValue(notifications);
    nav.subscribeNotificationResponses();
    await esperar();
    expect(warn).toHaveBeenCalledWith("No se pudo procesar la notificacion inicial", error);
  });

  it("registra el error de configuración", async () => {
    const error = new Error("configuración");
    mockConfigure.mockRejectedValue(error);
    nav.subscribeNotificationResponses();
    await esperar();
    expect(warn).toHaveBeenCalledWith("No se pudo inicializar notificaciones push", error);
  });
});