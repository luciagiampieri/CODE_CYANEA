const mockDb = {
  execSync: jest.fn(),
  runSync: jest.fn(),
  getAllSync: jest.fn(),
  getFirstSync: jest.fn(),
};
const mockBorrados = [];
const mockCreadas = [];
const mockEstado = { existe: true, fallaAlBorrar: false };

jest.mock("../database/database", () => ({ __esModule: true, default: mockDb }));

jest.mock("../services/api", () => ({
  getStoredToken: jest.fn(),
  getTripDetail: jest.fn(),
  getTripDocuments: jest.fn(),
  resolveApiBaseUrl: () => "http://api.test/api/v1",
}));

jest.mock("expo-file-system", () => {
  const unir = (partes) => partes.map((p) => (typeof p === "string" ? p : p.uri)).join("/");
  class MockEntrada {
    constructor(...partes) {
      this.uri = unir(partes);
    }
    get exists() {
      return mockEstado.existe;
    }
    create() {
      mockCreadas.push(this.uri);
    }
    delete() {
      if (mockEstado.fallaAlBorrar) throw new Error("archivo bloqueado");
      mockBorrados.push(this.uri);
    }
  }
  class MockDirectory extends MockEntrada {}
  class MockFile extends MockEntrada {}
  MockFile.downloadFileAsync = jest.fn();
  return {
    Directory: MockDirectory,
    File: MockFile,
    Paths: { document: { uri: "file:///docs" } },
  };
});

const { Platform } = require("react-native");
const { File, Paths } = require("expo-file-system");
const api = require("../services/api");
const offline = require("../database/offlineViajes");

const RAIZ = "file:///docs/viajes-offline";
const VIAJE = { id: 5, title: "Viaje a Salta", status: "activo", hasLeft: false };
const DOCUMENTO = {
  IdDocumento: 9,
  IdViaje: 5,
  NombreArchivo: "pasaje.jpg",
  TamanoBytes: 1000,
  FechaSubida: "v1",
};
const esperar = () => new Promise((resolve) => setTimeout(resolve, 0));

function fila(idDocumento, { idViaje = 5, version = "v1", tamano = 10 } = {}) {
  return {
    id_documento: idDocumento,
    id_viaje: idViaje,
    datos: JSON.stringify({ IdDocumento: idDocumento, IdViaje: idViaje }),
    uri: `${RAIZ}/${idViaje}/${idDocumento}-viejo.jpg`,
    tamano_bytes: tamano,
    version,
    guardado_en: "2026-10-01T00:00:00.000Z",
  };
}

function cargarBase({ ids = [], documentos = [], itinerarios = [] } = {}) {
  mockDb.getAllSync.mockImplementation((sql, params) => {
    if (sql.includes("UNION")) return ids.map((id) => ({ id_viaje: id }));
    if (sql.includes("FROM itinerarios_offline")) return itinerarios;
    if (params) return documentos.filter((d) => d.id_viaje === params[0]);
    return documentos;
  });
  mockDb.getFirstSync.mockImplementation((sql, params) =>
    sql.includes("FROM documentos_offline")
      ? documentos.find((d) => d.id_documento === params[0]) ?? null
      : null
  );
}

function ejecuciones(fragmento) {
  return mockDb.runSync.mock.calls.filter(([sql]) => sql.includes(fragmento));
}

function fallar(mensaje = "base bloqueada") {
  return () => {
    throw new Error(mensaje);
  };
}

function permitirViajes(ids) {
  global.fetch.mockResolvedValue({ ok: true, json: async () => ({ IdsViajes: ids }) });
}

const fetchOriginal = global.fetch;
const sistemaOriginal = Platform.OS;
let errorSpy;
let logSpy;

beforeEach(() => {
  jest.clearAllMocks();
  mockBorrados.length = 0;
  mockCreadas.length = 0;
  mockEstado.existe = true;
  mockEstado.fallaAlBorrar = false;
  mockDb.execSync.mockImplementation(() => {});
  mockDb.runSync.mockImplementation(() => {});
  cargarBase();
  Object.defineProperty(Paths, "availableDiskSpace", {
    configurable: true,
    writable: true,
    value: 50000000,
  });
  File.downloadFileAsync.mockReset();
  File.downloadFileAsync.mockImplementation(async (url, destino) => ({
    uri: destino.uri,
    size: 2048,
  }));
  api.getStoredToken.mockResolvedValue("token-test");
  api.getTripDetail.mockReset();
  api.getTripDetail.mockResolvedValue(VIAJE);
  api.getTripDocuments.mockResolvedValue([]);
  global.fetch = jest.fn();
  Platform.OS = "ios";
  errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
  logSpy = jest.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  errorSpy.mockRestore();
  logSpy.mockRestore();
});

afterAll(() => {
  global.fetch = fetchOriginal;
  Platform.OS = sistemaOriginal;
});

describe("reglas offline", () => {
  it.each(["Network error", "Failed to fetch", "timeout", "Request timed out", "Offline"])(
    "reconoce como error de red: %s",
    (mensaje) => {
      expect(offline.esErrorDeRed(new Error(mensaje))).toBe(true);
    }
  );

  it("no confunde otros errores con problemas de red", () => {
    expect(offline.esErrorDeRed(null)).toBe(false);
    expect(offline.esErrorDeRed(new Error())).toBe(false);
    expect(offline.esErrorDeRed({ message: "timeout", response: { status: 500 } })).toBe(false);
  });

  it("solo habilita viajes activos que el usuario no abandonó", () => {
    expect(offline.viajeDisponibleOffline({ status: "ACTIVO" })).toBe(true);
    expect(offline.viajeDisponibleOffline({ status: "activo", hasLeft: true })).toBe(false);
    expect(offline.viajeDisponibleOffline({})).toBe(false);
    expect(offline.viajeDisponibleOffline(null)).toBe(false);
  });

  it("obtiene la versión del documento", () => {
    expect(offline.versionDocumento({ FechaActualizacion: "v2", FechaSubida: "v1" })).toBe("v2");
    expect(offline.versionDocumento({ FechaSubida: "v1" })).toBe("v1");
    expect(offline.versionDocumento()).toBe("");
  });

  it("está disponible en el celular y no en la web", () => {
    expect(offline.offlineDisponible()).toBe(true);
    Platform.OS = "web";
    expect(offline.offlineDisponible()).toBe(false);
  });
});

describe("plataforma sin soporte", () => {
  it("no consulta ni modifica datos", async () => {
    Platform.OS = "web";

    expect(offline.obtenerItinerarioOffline(5)).toBeNull();
    expect(offline.obtenerDocumentoOffline(9)).toBeNull();
    expect(offline.listarIdsViajesOffline()).toEqual([]);
    expect(offline.listarDocumentosOffline()).toEqual([]);
    expect(offline.resumenEspacioOffline()).toEqual({ viajes: [], totalBytes: 0 });
    offline.quitarDocumentoOffline(9);
    offline.eliminarViajeOffline(5);
    offline.eliminarTodoOffline();
    await offline.sincronizarViajeOffline(5);
    await offline.sincronizarOffline();

    expect(mockDb.getAllSync).not.toHaveBeenCalled();
    expect(mockDb.getFirstSync).not.toHaveBeenCalled();
    expect(mockDb.runSync).not.toHaveBeenCalled();
    expect(mockDb.execSync).not.toHaveBeenCalled();
    expect(api.getTripDetail).not.toHaveBeenCalled();
    expect(api.getStoredToken).not.toHaveBeenCalled();
  });
});

describe("datos faltantes o base con errores", () => {
  it("ignora pedidos sin identificador", () => {
    expect(offline.guardarItinerarioOffline({})).toBeNull();
    expect(offline.obtenerItinerarioOffline(null)).toBeNull();
    expect(offline.obtenerDocumentoOffline(null)).toBeNull();
    offline.eliminarViajeOffline(null);
    expect(mockDb.runSync).not.toHaveBeenCalled();
    expect(mockDb.getFirstSync).not.toHaveBeenCalled();
  });

  it("devuelve null si no puede guardar el itinerario", () => {
    mockDb.runSync.mockImplementation(fallar());
    expect(offline.guardarItinerarioOffline(VIAJE)).toBeNull();
    expect(errorSpy).toHaveBeenCalled();
  });

  it("devuelve null si el itinerario guardado está dañado", () => {
    mockDb.getFirstSync.mockReturnValue({ detalle: "{", sincronizado_en: "fecha" });
    expect(offline.obtenerItinerarioOffline(5)).toBeNull();
    expect(errorSpy).toHaveBeenCalled();
  });

  it("devuelve valores vacíos si no puede leer la base", () => {
    mockDb.getFirstSync.mockImplementation(fallar());
    mockDb.getAllSync.mockImplementation(fallar());
    expect(offline.obtenerDocumentoOffline(9)).toBeNull();
    expect(offline.listarIdsViajesOffline()).toEqual([]);
    expect(offline.listarDocumentosOffline(5)).toEqual([]);
    expect(offline.resumenEspacioOffline()).toEqual({ viajes: [], totalBytes: 0 });
  });

  it("tolera una lectura sin resultados", () => {
    mockDb.getAllSync.mockReturnValue(undefined);
    expect(offline.listarIdsViajesOffline()).toEqual([]);
    expect(offline.listarDocumentosOffline()).toEqual([]);
  });

  it("conserva la ficha de un documento con datos dañados", () => {
    mockDb.getFirstSync.mockReturnValue({
      id_documento: 9,
      id_viaje: 5,
      datos: "{",
      uri: "file:///foto.jpg",
      guardado_en: "fecha",
    });
    expect(offline.obtenerDocumentoOffline(9)).toEqual({
      idDocumento: 9,
      idViaje: 5,
      documento: null,
      uri: "file:///foto.jpg",
      tamanoBytes: 0,
      version: "",
      guardadoEn: "fecha",
    });
  });

  it("borra los archivos aunque falle la base", () => {
    cargarBase({ documentos: [fila(9)] });
    mockDb.runSync.mockImplementation(fallar());
    mockDb.execSync.mockImplementation(fallar());

    expect(() => offline.quitarDocumentoOffline(9)).not.toThrow();
    expect(() => offline.eliminarViajeOffline(5)).not.toThrow();
    expect(() => offline.eliminarTodoOffline()).not.toThrow();

    expect(mockBorrados).toContain(`${RAIZ}/5/9-viejo.jpg`);
    expect(mockBorrados).toContain(`${RAIZ}/5`);
    expect(mockBorrados).toContain(RAIZ);
    expect(errorSpy).toHaveBeenCalledTimes(3);
  });

  it("borra los registros aunque fallen los archivos", () => {
    cargarBase({ documentos: [fila(9)] });
    mockEstado.fallaAlBorrar = true;

    offline.quitarDocumentoOffline(9);
    offline.eliminarViajeOffline(5);
    offline.eliminarTodoOffline();

    expect(ejecuciones("DELETE FROM documentos_offline WHERE id_documento")).toHaveLength(1);
    expect(ejecuciones("DELETE FROM itinerarios_offline")).toHaveLength(1);
    expect(mockDb.execSync).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalled();
  });

  it("no intenta borrar archivos que ya no existen", () => {
    cargarBase({ documentos: [fila(9)] });
    mockEstado.existe = false;
    offline.quitarDocumentoOffline(9);
    offline.eliminarViajeOffline(5);
    offline.eliminarTodoOffline();
    expect(mockBorrados).toEqual([]);
  });
});

describe("guardar documentos", () => {
  it("crea las carpetas si no existen", async () => {
    mockEstado.existe = false;
    await offline.guardarDocumentoOffline(DOCUMENTO);
    expect(mockCreadas).toEqual([RAIZ, `${RAIZ}/5`]);
  });

  it("borra el archivo anterior si cambió de nombre", async () => {
    cargarBase({ documentos: [fila(9)] });
    await offline.guardarDocumentoOffline(DOCUMENTO);
    expect(mockBorrados).toEqual([`${RAIZ}/5/9-viejo.jpg`]);
  });

  it("descarga aunque no pueda consultar el espacio libre", async () => {
    Object.defineProperty(Paths, "availableDiskSpace", {
      configurable: true,
      get: fallar("sin acceso"),
    });
    await offline.guardarDocumentoOffline(DOCUMENTO);
    expect(File.downloadFileAsync).toHaveBeenCalledTimes(1);
  });

  it("usa el tamaño informado y un nombre de respaldo", async () => {
    File.downloadFileAsync.mockImplementation(async (url, destino) => ({ uri: destino.uri }));
    await offline.guardarDocumentoOffline({ ...DOCUMENTO, NombreArchivo: null });
    const parametros = ejecuciones("INSERT OR REPLACE INTO documentos_offline")[0][1];
    expect(parametros[3]).toBe(`${RAIZ}/5/9-documento`);
    expect(parametros[4]).toBe(1000);
  });

  it("no registra el documento si falla la descarga", async () => {
    File.downloadFileAsync.mockRejectedValue(new Error("descarga interrumpida"));
    await expect(offline.guardarDocumentoOffline(DOCUMENTO)).rejects.toThrow(
      "descarga interrumpida"
    );
    expect(ejecuciones("INSERT OR REPLACE INTO documentos_offline")).toHaveLength(0);
  });
});

describe("resumen de espacio", () => {
  const documentos = [
    fila(1, { tamano: 1000 }),
    fila(2, { tamano: 500 }),
    fila(3, { idViaje: 7, tamano: 200 }),
  ];

  it("agrupa los documentos por viaje y suma su tamaño", () => {
    cargarBase({ documentos, itinerarios: [{ id_viaje: 5, titulo: "Viaje a Salta" }] });
    const resumen = offline.resumenEspacioOffline();

    expect(resumen.totalBytes).toBe(1700);
    expect(resumen.viajes).toHaveLength(2);
    expect(resumen.viajes[0]).toMatchObject({
      idViaje: 5,
      titulo: "Viaje a Salta",
      tamanoBytes: 1500,
    });
    expect(resumen.viajes[0].documentos.map((d) => d.idDocumento)).toEqual([1, 2]);
    expect(resumen.viajes[1]).toMatchObject({ idViaje: 7, titulo: "Viaje", tamanoBytes: 200 });
  });

  it("muestra los documentos aunque no pueda leer los títulos", () => {
    mockDb.getAllSync.mockImplementation((sql) => {
      if (sql.includes("FROM itinerarios_offline")) throw new Error("base bloqueada");
      return documentos;
    });
    const resumen = offline.resumenEspacioOffline();
    expect(resumen.viajes.map((viaje) => viaje.titulo)).toEqual(["Viaje", "Viaje"]);
    expect(resumen.totalBytes).toBe(1700);
  });
});

describe("sincronizar un viaje", () => {
  it("elimina la copia si el viaje ya no existe", async () => {
    api.getTripDetail.mockRejectedValue(Object.assign(new Error("No existe"), { status: 404 }));
    await offline.sincronizarViajeOffline(5);
    expect(ejecuciones("DELETE FROM itinerarios_offline")[0][1]).toEqual([5]);
  });

  it("conserva la copia y propaga un error del servidor", async () => {
    api.getTripDetail.mockRejectedValue(Object.assign(new Error("Error interno"), { status: 500 }));
    await expect(offline.sincronizarViajeOffline(5)).rejects.toThrow("Error interno");
    expect(mockDb.runSync).not.toHaveBeenCalled();
  });

  it("elimina la copia de un viaje finalizado sin pedir sus documentos", async () => {
    api.getTripDetail.mockResolvedValue({ ...VIAJE, status: "finalizado" });
    await offline.sincronizarViajeOffline(5);
    expect(ejecuciones("DELETE FROM itinerarios_offline")).toHaveLength(1);
    expect(api.getTripDocuments).not.toHaveBeenCalled();
  });

  it("no pide documentos si no hay ninguno guardado", async () => {
    await offline.sincronizarViajeOffline(5);
    expect(ejecuciones("INSERT OR REPLACE INTO itinerarios_offline")).toHaveLength(1);
    expect(api.getTripDocuments).not.toHaveBeenCalled();
  });

  it("actualiza los datos sin descargar si la versión no cambió", async () => {
    cargarBase({ documentos: [fila(9)] });
    api.getTripDocuments.mockResolvedValue([DOCUMENTO]);
    await offline.sincronizarViajeOffline(5);
    expect(ejecuciones("UPDATE documentos_offline")[0][1]).toEqual([JSON.stringify(DOCUMENTO), 9]);
    expect(File.downloadFileAsync).not.toHaveBeenCalled();
  });

  it("tolera un error al actualizar los datos", async () => {
    cargarBase({ documentos: [fila(9)] });
    api.getTripDocuments.mockResolvedValue([DOCUMENTO]);
    mockDb.runSync.mockImplementation((sql) => {
      if (sql.includes("UPDATE documentos_offline")) throw new Error("base bloqueada");
    });
    await expect(offline.sincronizarViajeOffline(5)).resolves.toBeUndefined();
    expect(errorSpy).toHaveBeenCalled();
  });

  it("sigue con el próximo documento si falla una descarga", async () => {
    cargarBase({ documentos: [fila(1), fila(2)] });
    api.getTripDocuments.mockResolvedValue([
      { ...DOCUMENTO, IdDocumento: 1, FechaActualizacion: "v2" },
      { ...DOCUMENTO, IdDocumento: 2, FechaActualizacion: "v2" },
    ]);
    File.downloadFileAsync.mockRejectedValueOnce(new Error("descarga interrumpida"));

    await offline.sincronizarViajeOffline(5);

    expect(File.downloadFileAsync).toHaveBeenCalledTimes(2);
    const guardados = ejecuciones("INSERT OR REPLACE INTO documentos_offline");
    expect(guardados).toHaveLength(1);
    expect(guardados[0][1][0]).toBe(2);
  });
});

describe("sincronización general", () => {
  it("no consulta el acceso sin una sesión", async () => {
    api.getStoredToken.mockResolvedValue(null);
    await offline.sincronizarOffline();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("conserva los datos si no puede consultar el acceso", async () => {
    cargarBase({ ids: [5] });
    global.fetch.mockResolvedValue({ ok: false, status: 500 });
    await offline.sincronizarOffline();
    expect(mockDb.runSync).not.toHaveBeenCalled();
    expect(logSpy).toHaveBeenCalledWith(
      "No se pudo sincronizar la información offline:",
      "No se pudo consultar el acceso offline"
    );
  });

  it("se detiene si se corta la conexión", async () => {
    cargarBase({ ids: [5, 7] });
    permitirViajes([5, 7]);
    api.getTripDetail.mockRejectedValue(new TypeError("Network request failed"));
    await offline.sincronizarOffline();
    expect(api.getTripDetail).toHaveBeenCalledTimes(1);
  });

  it("sigue con los demás viajes ante un error del servidor", async () => {
    cargarBase({ ids: [5, 7] });
    permitirViajes([5, 7]);
    api.getTripDetail.mockRejectedValue(Object.assign(new Error("Error interno"), { status: 500 }));
    await offline.sincronizarOffline();
    expect(api.getTripDetail.mock.calls).toEqual([[5], [7]]);
  });

  it("no inicia otra sincronización mientras hay una en curso", async () => {
    let responder;
    global.fetch.mockReturnValue(
      new Promise((resolve) => {
        responder = resolve;
      })
    );
    const primera = offline.sincronizarOffline();
    await esperar();
    await offline.sincronizarOffline();
    expect(global.fetch).toHaveBeenCalledTimes(1);

    responder({ ok: true, json: async () => ({ IdsViajes: [] }) });
    await primera;

    permitirViajes([]);
    await offline.sincronizarOffline();
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });
});