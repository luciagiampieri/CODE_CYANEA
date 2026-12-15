const { eliminarTodoOffline } = require("../database/offlineViajes.web");

const original = Object.getOwnPropertyDescriptor(globalThis, "window");

function definirWindow(valor) {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    writable: true,
    value: valor,
  });
}

function crearAlmacen(inicial) {
  const datos = new Map(Object.entries(inicial));
  return {
    datos,
    get length() {
      return datos.size;
    },
    key: (indice) => Array.from(datos.keys())[indice] ?? null,
    removeItem: (clave) => datos.delete(clave),
  };
}

afterAll(() => {
  if (original) Object.defineProperty(globalThis, "window", original);
  else delete globalThis.window;
});

describe("cerrar sesión en la web", () => {
  it("borra todos los datos offline y conserva el resto", () => {
    const almacen = crearAlmacen({
      "cyanea:offline:itinerario:5": "{}",
      "cyanea:offline:itinerario:7": "{}",
      auth_token: "token",
      "cyanea:offline:documentos": "{}",
      "cyanea:offline:archivo:9": "data:",
      cyanea_pending_invitation: "invitacion",
    });
    definirWindow({ localStorage: almacen });

    eliminarTodoOffline();

    expect(Array.from(almacen.datos.keys())).toEqual([
      "auth_token",
      "cyanea_pending_invitation",
    ]);
  });

  it("no falla si el navegador no tiene almacenamiento", () => {
    definirWindow({});
    expect(() => eliminarTodoOffline()).not.toThrow();
  });
});