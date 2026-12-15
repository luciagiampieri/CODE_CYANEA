const mockPlatform = { OS: "android" };
const mockGetContentUri = jest.fn();
const mockStartActivity = jest.fn();
const mockIsAvailable = jest.fn();
const mockShare = jest.fn();

jest.mock("react-native", () => ({ Platform: mockPlatform }));
jest.mock("expo-file-system/legacy", () => ({ getContentUriAsync: mockGetContentUri }));
jest.mock("expo-intent-launcher", () => ({ startActivityAsync: mockStartActivity }));
jest.mock("expo-sharing", () => ({
  isAvailableAsync: mockIsAvailable,
  shareAsync: mockShare,
}));

const { abrirPdfOffline } = require("../utils/abrirPdfOffline");

const URI = "file:///docs/viajes-offline/5/9-pasaje.pdf";

beforeEach(() => {
  jest.resetAllMocks();
  mockPlatform.OS = "android";
  mockGetContentUri.mockResolvedValue("content://cyanea/pasaje.pdf");
  mockStartActivity.mockResolvedValue({});
  mockIsAvailable.mockResolvedValue(true);
  mockShare.mockResolvedValue();
});

describe("abrir un PDF guardado", () => {
  it("en Android usa el visor del dispositivo con permiso de lectura", async () => {
    await abrirPdfOffline(URI);
    expect(mockGetContentUri).toHaveBeenCalledWith(URI);
    expect(mockStartActivity).toHaveBeenCalledWith("android.intent.action.VIEW", {
      data: "content://cyanea/pasaje.pdf",
      flags: 1,
      type: "application/pdf",
    });
    expect(mockShare).not.toHaveBeenCalled();
  });

  it("en Android informa si no hay una aplicación para abrirlo", async () => {
    mockStartActivity.mockRejectedValue(new Error("No Activity found"));
    await expect(abrirPdfOffline(URI)).rejects.toThrow("No Activity found");
  });

  it("en iPhone abre el menú para elegir una aplicación", async () => {
    mockPlatform.OS = "ios";
    await abrirPdfOffline(URI);
    expect(mockShare).toHaveBeenCalledWith(URI, {
      mimeType: "application/pdf",
      UTI: "com.adobe.pdf",
    });
    expect(mockStartActivity).not.toHaveBeenCalled();
  });

  it("en iPhone informa si el menú no está disponible", async () => {
    mockPlatform.OS = "ios";
    mockIsAvailable.mockResolvedValue(false);
    await expect(abrirPdfOffline(URI)).rejects.toThrow("No se puede abrir el PDF");
    expect(mockShare).not.toHaveBeenCalled();
  });
});