const offline = require("../database/offlineViajes.web");

const CLAVE_ITINERARIO = "cyanea:offline:itinerario:5";
const CLAVE_ARCHIVO = "cyanea:offline:archivo:9";
const CLAVE_INDICE = "cyanea:offline:documentos";
const DOCUMENTO = {
  IdDocumento: 9,
  IdViaje: 5,
  NombreArchivo: "pasaje.jpg",
  UrlArchivo: "https://storage.test/pasaje.jpg",
};
const NOMBRES = ["window", "navigator", "fetch", "FileReader"];
const originales = NOMBRES.map((nombre) => [
  nombre,
  Object.getOwnPropertyDescriptor(globalThis, nombre),
]);

let datos;
let claveQueFalla;
let errorDeLectura;
let almacen;

function definir(nombre, valor) {
  Object.defineProperty(globalThis, nombre, {
    configurable: true,
    writable: true,
    value: valor,
  });
}

class LectorSimulado {
  readAsDataURL() {
    if (errorDeLectura) {
      this.error = errorDeLectura;
      this.onerror();
      return;
    }
    this.result = "data:image/jpeg;base64,AAAA";
    this.onload();
  }
}

function responderArchivo(size = 100) {
  globalThis.fetch.mockResolvedValue({ ok: true, blob: async () => ({ size }) });
}

beforeEach(() => {
  datos = new Map();
  claveQueFalla = null;
  errorDeLectura = null;
  almacen = {
    getItem: jest.fn((clave) => datos.get(clave) ?? null),
    setItem: jest.fn((clave, valor) => {
      if (clave === claveQueFalla) throw new Error("QuotaExceededError");
      datos.set(clave, valor);
    }),
    removeItem: jest.fn((clave) => datos.delete(clave)),
  };
  definir("window", { localStorage: almacen });
  definir("navigator", { onLine: true });
  definir("fetch", jest.fn());
  definir("FileReader", LectorSimulado);
  responderArchivo();
});

afterAll(() => {
  originales.forEach(([nombre, descriptor]) => {
    if (descriptor) Object.defineProperty(globalThis, nombre, descriptor);
    else delete globalThis[nombre];
  });
});

describe("disponibilidad en la web", () => {
  it("depende del almacenamiento del navegador", () => {
    expect(offline.offlineDisponible()).toBe(true);
    definir("window", {});
    expect(offline.offlineDisponible()).toBe(false);
    definir("window", undefined);
    expect(offline.offlineDisponible()).toBe(false);
  });

  it("tolera que el navegador bloquee el almacenamiento", () => {
    const ventana = {};
    Object.defineProperty(ventana, "localStorage", {
      get() {
        throw new Error("SecurityError");
      },
    });
    definir("window", ventana);
    expect(offline.offlineDisponible()).toBe(false);
  });

  it("no guarda ni lee datos sin almacenamiento", async () => {
    definir("window", {});
    expect(offline.guardarItinerarioOffline({ id: 5 })).toBeNull();
    expect(offline.obtenerItinerarioOffline(5)).toBeNull();
    expect(offline.listarDocumentosOffline(5)).toEqual([]);
    expect(() => offline.quitarDocumentoOffline(9)).not.toThrow();
    await expect(offline.guardarDocumentoOffline(DOCUMENTO)).rejects.toMatchObject({
      code: "NO_DISPONIBLE",
    });
  });
});

describe("errores de red en la web", () => {
  it("reconoce la falta de conexión", () => {
    expect(offline.esErrorDeRed(new TypeError("falló"))).toBe(true);
    expect(offline.esErrorDeRed(new Error("Load failed"))).toBe(true);
    definir("navigator", { onLine: false });
    expect(offline.esErrorDeRed(null)).toBe(true);
  });

  it("distingue los rechazos del servidor", () => {
    expect(offline.esErrorDeRed(null)).toBe(false);
    expect(offline.esErrorDeRed(new Error("Otro error"))).toBe(false);
    expect(
      offline.esErrorDeRed(Object.assign(new Error("network"), { status: 500 }))
    ).toBe(false);
  });
});

describe("itinerario en la web", () => {
  it("guarda y recupera el itinerario", () => {
    const detalle = { id: 5, title: "Viaje a Salta" };
    const sincronizadoEn = offline.guardarItinerarioOffline(detalle);
    expect(sincronizadoEn).toEqual(expect.any(String));
    expect(offline.obtenerItinerarioOffline(5)).toEqual({ detalle, sincronizadoEn });
  });

  it("acepta IdViaje como identificador", () => {
    offline.guardarItinerarioOffline({ IdViaje: 5 });
    expect(datos.has(CLAVE_ITINERARIO)).toBe(true);
  });

  it("devuelve null si falta el identificador o no hay espacio", () => {
    expect(offline.guardarItinerarioOffline({})).toBeNull();
    claveQueFalla = CLAVE_ITINERARIO;
    expect(offline.guardarItinerarioOffline({ id: 5 })).toBeNull();
  });

  it("devuelve null si los datos están dañados", () => {
    datos.set(CLAVE_ITINERARIO, "{");
    expect(offline.obtenerItinerarioOffline(5)).toBeNull();
  });
});

describe("documentos en la web", () => {
  it("guarda, lista y quita un documento", async () => {
    await offline.guardarDocumentoOffline(DOCUMENTO);

    expect(globalThis.fetch).toHaveBeenCalledWith(DOCUMENTO.UrlArchivo);
    expect(offline.listarDocumentosOffline("5")).toEqual([
      { idDocumento: 9, documento: DOCUMENTO, uri: "data:image/jpeg;base64,AAAA" },
    ]);
    expect(offline.listarDocumentosOffline(7)).toEqual([]);

    offline.quitarDocumentoOffline(9);
    expect(offline.listarDocumentosOffline(5)).toEqual([]);
    expect(datos.has(CLAVE_ARCHIVO)).toBe(false);
  });

  it("no lista un documento si falta su archivo", async () => {
    await offline.guardarDocumentoOffline(DOCUMENTO);
    datos.delete(CLAVE_ARCHIVO);
    expect(offline.listarDocumentosOffline(5)).toEqual([]);
  });

  it("informa si el servidor rechaza la descarga", async () => {
    globalThis.fetch.mockResolvedValue({ ok: false, status: 404 });
    await expect(offline.guardarDocumentoOffline(DOCUMENTO)).rejects.toMatchObject({
      code: "NO_DISPONIBLE",
    });
  });

  it("conserva el error original si no hay conexión", async () => {
    const error = new TypeError("Failed to fetch");
    definir("navigator", { onLine: false });
    globalThis.fetch.mockRejectedValue(error);
    await expect(offline.guardarDocumentoOffline(DOCUMENTO)).rejects.toBe(error);
  });

  it("acepta 4 MB y rechaza un archivo más grande", async () => {
    responderArchivo(4 * 1024 * 1024);
    await expect(offline.guardarDocumentoOffline(DOCUMENTO)).resolves.toBeUndefined();
    responderArchivo(4 * 1024 * 1024 + 1);
    await expect(offline.guardarDocumentoOffline(DOCUMENTO)).rejects.toMatchObject({
      code: "ESPACIO_INSUFICIENTE",
    });
  });

  it("propaga el error si no puede leer el archivo", async () => {
    errorDeLectura = new Error("archivo ilegible");
    await expect(offline.guardarDocumentoOffline(DOCUMENTO)).rejects.toBe(errorDeLectura);
  });

  it.each([CLAVE_ARCHIVO, CLAVE_INDICE])(
    "no deja un archivo suelto si falla la escritura de %s",
    async (clave) => {
      claveQueFalla = clave;
      await expect(offline.guardarDocumentoOffline(DOCUMENTO)).rejects.toMatchObject({
        code: "ESPACIO_INSUFICIENTE",
      });
      expect(datos.has(CLAVE_ARCHIVO)).toBe(false);
    }
  );

  it("no tiene una sincronización en segundo plano", async () => {
    await expect(offline.sincronizarOffline()).resolves.toBeNull();
  });
});