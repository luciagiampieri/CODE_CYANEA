import { Directory, File } from "expo-file-system";
import { Platform } from "react-native";

import * as api from "../services/api";

jest.mock("expo-file-system", () => {
  class MockFile {
    constructor(...partes) {
      this.uri = partes.map((parte) => parte?.uri ?? parte).join("/");
    }

    upload(url, opciones) {
      return MockFile.subir(this.uri, url, opciones);
    }
  }
  MockFile.subir = jest.fn();
  MockFile.downloadFileAsync = jest.fn();

  class MockDirectory {
    constructor(...partes) {
      this.uri = partes.join("/");
      this.exists = MockDirectory.existe;
      this.create = MockDirectory.crear;
    }
  }
  MockDirectory.existe = false;
  MockDirectory.crear = jest.fn();

  return {
    File: MockFile,
    Directory: MockDirectory,
    Paths: { document: "documentos", cache: "cache" },
    UploadType: { MULTIPART: "multipart" },
  };
});

class BlobFalso {}

class FormDataFalso {
  campos = [];

  append(...campo) {
    this.campos.push(campo);
  }
}

const plataformaOriginal = Platform.OS;

function respuesta(body = {}, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    json: async () => body,
    blob: async () => "binario",
  };
}

function definir(objeto, nombre, value) {
  Object.defineProperty(objeto, nombre, { configurable: true, writable: true, value });
}

beforeEach(() => {
  Platform.OS = "ios";
  global.fetch = jest.fn(async () => respuesta({ ok: true }));
  global.localStorage = { getItem: jest.fn(() => "token-test") };
  definir(global, "Blob", BlobFalso);
  definir(global, "FormData", FormDataFalso);
  URL.createObjectURL = jest.fn(() => "blob:archivo");
  URL.revokeObjectURL = jest.fn();
  File.subir.mockReset();
  File.subir.mockResolvedValue({ status: 201, body: '{"ok":true}', headers: {} });
  File.downloadFileAsync.mockReset();
  Directory.crear.mockReset();
  Directory.existe = false;
});

afterAll(() => {
  Platform.OS = plataformaOriginal;
});

const DATOS = { campo: "valor" };

describe("endpoints de suscripción, votaciones y perfil", () => {
  beforeEach(() => {
    Platform.OS = "web";
  });

  test.each([
    ["getAchievements", "GET", "/users/me/logros", [], null],
    ["getAvailablePlans", "GET", "/users/me/planes", [], null],
    ["getSubscriptionSummary", "GET", "/users/me/suscripcion/resumen", [], null],
    ["getSubscriptionStatus", "GET", "/users/me/suscripcion/estado", [], null],
    ["getSubscriptionManagement", "GET", "/users/me/suscripcion", [], null],
    ["getSubscriptionPayments", "GET", "/users/me/suscripcion/pagos", [], null],
    ["getAccountUsage", "GET", "/users/me/consumo?pagina=2", [2], null],
    ["cancelSubscription", "POST", "/users/me/suscripcion/cancelar", [], null],
    ["reactivateSubscription", "POST", "/users/me/suscripcion/reactivar", [], null],
    [
      "startSubscription",
      "POST",
      "/users/me/suscripcion",
      [{ modalidad: "mensual", aceptaRenovacionAutomatica: true }],
      { modalidad: "mensual", aceptaRenovacionAutomatica: true },
    ],
    [
      "resolverEmpateVotacion",
      "POST",
      "/votaciones/2/desempate",
      [2, 1],
      { idPropuesta: 1 },
    ],
    [
      "moveActivity",
      "PATCH",
      "/trips/7/days/3/activities/8/mover",
      [7, 3, 8, { idDiaDestino: 4 }],
      { idDiaDestino: 4, confirmarSuperposicion: false },
    ],
    [
      "moveActivity",
      "PATCH",
      "/trips/7/days/3/activities/8/mover",
      [
        7,
        3,
        8,
        { idDiaDestino: 4, confirmarSuperposicion: true, advertenciaHorario: DATOS },
      ],
      { idDiaDestino: 4, confirmarSuperposicion: true, advertenciaHorario: DATOS },
    ],
    [
      "resolveTripPlace",
      "GET",
      "/trips/7/places/resolve?placeId=p1&sessionToken=s1",
      [7, "p1", "s1"],
      null,
    ],
  ])("%s llama a %s %s", async (nombre, metodo, ruta, args, body) => {
    await expect(api[nombre](...args)).resolves.toEqual({ ok: true });
    const [url, opciones] = fetch.mock.calls[0];
    expect(url.endsWith(ruta)).toBe(true);
    expect(opciones.method ?? "GET").toBe(metodo);
    expect(opciones.headers.Authorization).toBe("Bearer token-test");
    if (body) expect(JSON.parse(opciones.body)).toEqual(body);
  });
});

const SUBIDAS = [
  {
    nombre: "uploadProfilePhoto",
    args: (archivo) => [archivo],
    ruta: "/users/me/photo",
    metodo: "POST",
    error: "No se pudo subir la foto de perfil",
  },
  {
    nombre: "uploadTripCover",
    args: (archivo) => [7, archivo],
    ruta: "/trips/7/cover",
    metodo: "POST",
    error: "No se pudo subir la portada del viaje",
  },
  {
    nombre: "uploadTripDocument",
    args: (archivo) => [7, archivo, 2, "foto.jpg", true, 4],
    ruta: "/trips/7/documents",
    metodo: "POST",
    error: "No se pudo subir el documento",
  },
  {
    nombre: "updateTripDocument",
    args: (archivo) => [7, 9, archivo, 2, "foto.jpg", true],
    ruta: "/trips/7/documents/9",
    metodo: "PUT",
    error: "No se pudo actualizar el documento",
  },
  {
    nombre: "scanReceipt",
    args: (archivo) => [7, archivo],
    ruta: "/gastos/trips/7/escanear-comprobante",
    metodo: "POST",
    error: "No se pudo escanear el comprobante",
  },
  {
    nombre: "attachReceiptToExpense",
    args: (archivo) => [5, archivo],
    ruta: "/gastos/5/comprobante",
    metodo: "POST",
    error: "No se pudo guardar el comprobante en el repositorio",
  },
];

const FLEXIBLES = SUBIDAS.slice(0, 4);
const archivo = {
  uri: "file:///foto.jpg",
  mimeType: "image/png",
  fileName: "foto.jpg",
  name: "foto.jpg",
};

describe("subida de archivos en el celular", () => {
  test.each(SUBIDAS)("$nombre envía el archivo", async ({ nombre, args, ruta, metodo }) => {
    await expect(api[nombre](...args(archivo))).resolves.toEqual({ ok: true });
    const [uri, url, opciones] = File.subir.mock.calls[0];
    expect(uri).toBe("file:///foto.jpg");
    expect(url.endsWith(ruta)).toBe(true);
    expect(opciones).toMatchObject({
      httpMethod: metodo,
      uploadType: "multipart",
      fieldName: "archivo",
      mimeType: "image/png",
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  test.each(SUBIDAS)("$nombre muestra el error del servidor", async ({ nombre, args }) => {
    File.subir.mockResolvedValue({
      status: 413,
      body: '{"detail":"El archivo es muy grande"}',
      headers: {},
    });
    await expect(api[nombre](...args(archivo))).rejects.toThrow("El archivo es muy grande");
  });

  test.each(SUBIDAS)(
    "$nombre usa un mensaje propio si la respuesta no se entiende",
    async ({ nombre, args, error }) => {
      File.subir.mockResolvedValue({ status: 500, body: "<html>", headers: {} });
      await expect(api[nombre](...args(archivo))).rejects.toThrow(error);
    }
  );

  test.each(FLEXIBLES)("$nombre acepta una respuesta de texto", async ({ nombre, args }) => {
    File.subir.mockResolvedValue({ status: 200, body: "listo", headers: {} });
    await expect(api[nombre](...args(archivo))).resolves.toBe("listo");
  });

  test("envía los datos del documento junto con el archivo", async () => {
    await api.uploadTripDocument(7, archivo, 2, "pasaje.pdf", false, 4);
    expect(File.subir.mock.calls[0][2].parameters).toEqual({
      IdCategoriaDocumento: "2",
      EsPublico: "false",
      NombreArchivo: "pasaje.pdf",
      IdChecklist: "4",
    });
  });

  test("conserva el detalle y el código de un error", async () => {
    const detalle = { codigo: "repetido", mensaje: "Ya existe" };
    File.subir.mockResolvedValue({
      status: 409,
      body: JSON.stringify({ detail: detalle }),
      headers: { "x-error-code": "DOCUMENTO_REPETIDO" },
    });
    await expect(
      api.uploadTripDocument(7, archivo, 2, "pasaje.pdf", true)
    ).rejects.toMatchObject({
      message: "Ya existe",
      status: 409,
      code: "DOCUMENTO_REPETIDO",
      detalle,
    });
  });

  test("une los errores de validación", async () => {
    File.subir.mockResolvedValue({
      status: 422,
      body: JSON.stringify({ detail: [{ msg: "Falta el archivo" }, { message: "Tipo inválido" }] }),
      headers: {},
    });
    await expect(api.scanReceipt(7, archivo)).rejects.toThrow(
      "Falta el archivo. Tipo inválido"
    );
  });

  test("edita los datos de un documento sin cambiar el archivo", async () => {
    await api.updateTripDocument(7, 9, null, "2", "Nuevo nombre", false);
    const [url, opciones] = fetch.mock.calls[0];
    expect(url.endsWith("/trips/7/documents/9")).toBe(true);
    expect(opciones.method).toBe("PUT");
    expect(JSON.parse(opciones.body)).toEqual({
      IdCategoriaDocumento: 2,
      NombreArchivo: "Nuevo nombre",
      EsPublico: false,
    });
    expect(File.subir).not.toHaveBeenCalled();
  });

  test("entrega la dirección de la foto sin descargarla", async () => {
    const fuente = await api.getActivitySuggestionPhotoSource(7, 4);
    expect(fuente.uri.endsWith("/trips/7/sugerencias-actividades/4/foto")).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("subida de archivos en la web", () => {
  beforeEach(() => {
    Platform.OS = "web";
  });

  function ultimoPedido() {
    const [url, opciones] = fetch.mock.calls.at(-1);
    return { url, ...opciones, campos: opciones.body.campos };
  }

  test.each(SUBIDAS)(
    "$nombre envía el archivo elegido",
    async ({ nombre, args, ruta, metodo }) => {
      const file = new Blob();
      await expect(api[nombre](...args({ ...archivo, file }))).resolves.toEqual({ ok: true });
      const pedido = ultimoPedido();
      expect(pedido.url.endsWith(ruta)).toBe(true);
      expect(pedido.method).toBe(metodo);
      expect(pedido.headers.Authorization).toBe("Bearer token-test");
      expect(pedido.campos[0][1]).toBe(file);
      expect(pedido.campos[0][2]).toBe("foto.jpg");
    }
  );

  test.each(SUBIDAS)("$nombre recupera un archivo temporal", async ({ nombre, args }) => {
    await api[nombre](...args({ ...archivo, uri: "blob:temporal" }));
    expect(fetch.mock.calls[0][0]).toBe("blob:temporal");
    expect(ultimoPedido().campos[0]).toEqual(["archivo", "binario", "foto.jpg"]);
  });

  test.each(FLEXIBLES)("$nombre acepta otros archivos", async ({ nombre, args }) => {
    await api[nombre](...args(archivo));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(ultimoPedido().campos[0][1]).toBe(archivo);
  });

  test("envía los datos del documento junto con el archivo", async () => {
    await api.uploadTripDocument(7, { ...archivo, file: new Blob() }, 2, "foto.jpg", true, 4);
    expect(ultimoPedido().campos.slice(1)).toEqual([
      ["IdCategoriaDocumento", "2"],
      ["NombreArchivo", "foto.jpg"],
      ["EsPublico", "true"],
      ["IdChecklist", "4"],
    ]);
  });

  test("edita los datos de un documento sin cambiar el archivo", async () => {
    await api.updateTripDocument(7, 9, null, 2, "Nuevo nombre", false);
    expect(ultimoPedido().campos).toEqual([
      ["IdCategoriaDocumento", "2"],
      ["EsPublico", "false"],
      ["NombreArchivo", "Nuevo nombre"],
    ]);
  });
});

describe("descargas en el celular", () => {
  test("guarda un documento y crea la carpeta si hace falta", async () => {
    File.downloadFileAsync.mockResolvedValue({ uri: "guardado" });
    await expect(api.downloadTripDocument(7, 9, "pasaje.pdf")).resolves.toEqual({
      uri: "guardado",
    });
    const [url, destino, opciones] = File.downloadFileAsync.mock.calls[0];
    expect(url.endsWith("/trips/7/documents/9/download")).toBe(true);
    expect(destino.uri).toBe("documentos/documentos-viaje/pasaje.pdf");
    expect(opciones.idempotent).toBe(true);
    expect(Directory.crear).toHaveBeenCalledTimes(1);

    Directory.existe = true;
    await api.downloadTripDocument(7, 9);
    expect(Directory.crear).toHaveBeenCalledTimes(1);
    expect(File.downloadFileAsync.mock.calls[1][1].uri).toBe(
      "documentos/documentos-viaje/documento-9"
    );
  });

  test("informa por qué no pudo guardar un documento", async () => {
    File.downloadFileAsync.mockRejectedValue(new Error("Sin espacio"));
    await expect(api.downloadTripDocument(7, 9)).rejects.toThrow("Sin espacio");
  });

  test("exporta el itinerario en PDF", async () => {
    File.downloadFileAsync.mockResolvedValue({ uri: "itinerario-guardado" });
    await expect(api.exportItinerary(7)).resolves.toEqual({
      uri: "itinerario-guardado",
      nombre: "Itinerario.pdf",
      formato: "pdf",
    });
    expect(File.downloadFileAsync.mock.calls[0][1].uri).toBe(
      "cache/exportaciones/Itinerario.pdf"
    );
  });

  test.each([
    [respuesta({ detail: "El día está vacío" }, 422), "El día está vacío"],
    [respuesta(), "No se pudo exportar el itinerario. Intentá de nuevo."],
  ])("explica por qué falló la exportación", async (resultado, mensaje) => {
    File.downloadFileAsync.mockRejectedValue(new Error("descarga fallida"));
    fetch.mockResolvedValue(resultado);
    await expect(api.exportItinerary(7)).rejects.toThrow(mensaje);
  });
});

describe("descargas en la web", () => {
  let enlace;

  beforeEach(() => {
    Platform.OS = "web";
    enlace = { click: jest.fn(), remove: jest.fn() };
    if (typeof window === "undefined") definir(global, "window", global);
    definir(window, "document", {
      createElement: () => enlace,
      body: { appendChild: jest.fn() },
    });
  });

  test("descarga un documento con su nombre", async () => {
    await expect(api.downloadTripDocument(7, 9, "pasaje.pdf")).resolves.toEqual({
      uri: "blob:archivo",
      nombre: "pasaje.pdf",
    });
    expect(enlace).toMatchObject({ href: "blob:archivo", download: "pasaje.pdf" });
    expect(enlace.click).toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:archivo");
  });

  test("exporta los días elegidos", async () => {
    const temporizador = jest.spyOn(global, "setTimeout").mockImplementation((accion) => {
      accion();
      return 0;
    });
    try {
      await expect(
        api.exportItinerary(7, {
          formato: "ics",
          dias: [11, 12],
          nombreArchivo: "Viaje.ics",
        })
      ).resolves.toEqual({ uri: "blob:archivo", nombre: "Viaje.ics", formato: "ics" });
      expect(fetch.mock.calls[0][0]).toContain(
        "/trips/7/itinerario/exportar?formato=ics&dias=11&dias=12"
      );
      expect(enlace.download).toBe("Viaje.ics");
      expect(enlace.click).toHaveBeenCalled();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:archivo");
    } finally {
      temporizador.mockRestore();
    }
  });

  test.each([
    ["downloadTripDocument", [7, 9]],
    ["exportItinerary", [7]],
  ])("%s informa un error sin descargar nada", async (nombre, args) => {
    fetch.mockResolvedValue(respuesta({ detail: "Sin permisos" }, 403));
    await expect(api[nombre](...args)).rejects.toThrow("Sin permisos");
    expect(enlace.click).not.toHaveBeenCalled();
  });
});