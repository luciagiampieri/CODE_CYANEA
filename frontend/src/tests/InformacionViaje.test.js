import { fireEvent, render, waitFor } from "@testing-library/react-native";

import InformationByCategory from "../components/trip/InformationByCategory";
import { appAlert } from "../components/ui/AppDialog";
import InformationScreen from "../screens/InformationScreen";
import { createRepositorioItem, updateRepositorioItem } from "../services/api";
import { centerInScroll } from "../utils/scrollHelpers";

jest.mock("../services/api", () => ({
  createRepositorioItem: jest.fn(),
  updateRepositorioItem: jest.fn(),
}));
jest.mock("../utils/scrollHelpers", () => ({ centerInScroll: jest.fn() }));
jest.mock("../utils/tecladoExperimental", () => ({ tecladoUnificado: () => false }));
jest.mock("../components/ui/AppDialog", () => ({ __esModule: true, appAlert: jest.fn() }));
jest.mock("../components/ui/AppModal", () => {
  const { View } = require("react-native");
  return {
    __esModule: true,
    default: ({ visible, children }) => (visible ? <View>{children}</View> : null),
  };
});
jest.mock("../components/ui/PrimaryButton", () => {
  const { Pressable, Text } = require("react-native");
  return {
    __esModule: true,
    default: ({ label, onPress }) => (
      <Pressable onPress={onPress} testID="guardar">
        <Text>{label}</Text>
      </Pressable>
    ),
  };
});

beforeEach(() => {
  jest.clearAllMocks();
  createRepositorioItem.mockReset();
  updateRepositorioItem.mockReset();
});

describe("formulario de información", () => {
  function propiedades(cambios = {}) {
    return {
      visible: true,
      tripId: 5,
      item: null,
      onClose: jest.fn(),
      onItemGuardado: jest.fn(),
      ...cambios,
    };
  }

  test("exige título y contenido", async () => {
    const utils = await render(<InformationScreen {...propiedades()} />);
    await fireEvent.press(utils.getByTestId("guardar"));
    expect(utils.getByText("El título es obligatorio")).toBeTruthy();
    expect(utils.getByText("El contenido es obligatorio")).toBeTruthy();
    expect(createRepositorioItem).not.toHaveBeenCalled();
  });

  test("guarda información privada", async () => {
    const item = { IdItemRepositorio: 4 };
    createRepositorioItem.mockResolvedValue({ item });
    const props = propiedades();
    const utils = await render(<InformationScreen {...props} />);
    await fireEvent.changeText(utils.getByPlaceholderText("Hotel del viaje"), " Hotel ");
    await fireEvent.changeText(
      utils.getByPlaceholderText("Enlace, Dirección o Contacto"),
      " Calle 1 "
    );
    await fireEvent.press(utils.getByText("Dirección"));
    await fireEvent.press(utils.getByText("Privado"));
    expect(utils.getByText("Solo vos vas a poder verlo.")).toBeTruthy();
    await fireEvent.press(utils.getByTestId("guardar"));
    expect(createRepositorioItem).toHaveBeenCalledWith(5, {
      titulo: "Hotel",
      tipo: "direccion",
      contenido: "Calle 1",
      descripcion: null,
      esPublico: false,
    });
    expect(props.onItemGuardado).toHaveBeenCalledWith(item);
    expect(props.onClose).toHaveBeenCalled();
    expect(appAlert).toHaveBeenCalledWith(
      "Guardado",
      "La información se guardó correctamente."
    );
  });

  test("edita la información existente", async () => {
    updateRepositorioItem.mockResolvedValue({
      item: { IdItemRepositorio: 4 },
      message: "Cambios guardados",
    });
    const item = {
      IdItemRepositorio: 4,
      Titulo: "Guía",
      Tipo: "contacto",
      Contenido: "3511234",
      Descripcion: "",
      EsPublico: false,
    };
    const utils = await render(<InformationScreen {...propiedades({ item })} />);
    expect(utils.getByText("Editar información")).toBeTruthy();
    await fireEvent.changeText(
      utils.getByPlaceholderText("Aclaración adicional"),
      "Llamar antes"
    );
    await fireEvent.press(utils.getByText("Público"));
    await fireEvent.press(utils.getByTestId("guardar"));
    expect(updateRepositorioItem).toHaveBeenCalledWith(5, 4, {
      titulo: "Guía",
      tipo: "contacto",
      contenido: "3511234",
      descripcion: "Llamar antes",
      esPublico: true,
    });
    expect(appAlert).toHaveBeenCalledWith("Actualizado", "Cambios guardados");
  });

  test("mantiene el formulario abierto si falla el guardado", async () => {
    updateRepositorioItem.mockRejectedValue(new Error("Sin permisos"));
    const props = propiedades({
      item: {
        IdItemRepositorio: 4,
        Titulo: "Guía",
        Tipo: "contacto",
        Contenido: "3511234",
        EsPublico: true,
      },
    });
    const utils = await render(<InformationScreen {...props} />);
    await fireEvent.press(utils.getByTestId("guardar"));
    expect(appAlert).toHaveBeenCalledWith("No se pudo guardar", "Sin permisos");
    expect(props.onClose).not.toHaveBeenCalled();
    expect(utils.getByText("Guardar cambios")).toBeTruthy();
  });

  test("se limpia al cerrar y volver a abrir", async () => {
    const props = propiedades();
    const utils = await render(<InformationScreen {...props} />);
    await fireEvent.changeText(utils.getByPlaceholderText("Hotel del viaje"), "Hotel");
    await fireEvent.press(utils.getByTestId("close-modal-button"));
    expect(props.onClose).toHaveBeenCalled();
    await utils.rerender(<InformationScreen {...props} visible={false} />);
    await utils.rerender(<InformationScreen {...props} visible />);
    expect(utils.getByPlaceholderText("Hotel del viaje").props.value).toBe("");
  });
});

describe("información por categoría", () => {
  const reserva = {
    IdItemRepositorio: 1,
    Tipo: "enlace",
    Titulo: "Reserva",
    Contenido: "https://hotel.test",
    Descripcion: "Ingreso a las 14",
    EsPublico: true,
    EsPropio: true,
    NombreUsuarioCreador: "Ana",
  };
  const guia = {
    IdItemRepositorio: 2,
    Tipo: "contacto",
    Titulo: "Guía",
    Contenido: "3511234",
    EsPublico: false,
    EsPropio: false,
    NombreUsuarioCreador: "Juan",
  };
  const colectivo = {
    IdItemRepositorio: 3,
    Tipo: "transporte",
    Titulo: "Colectivo",
    Contenido: "Línea 10",
    EsPublico: true,
    EsPropio: false,
    NombreUsuarioCreador: "Juan",
  };
  const items = [reserva, guia, colectivo];

  const presionar = async (utils, id) => fireEvent.press(await utils.findByTestId(id));
  const abrir = (props = {}) => render(<InformationByCategory items={items} {...props} />);

  test("explica qué aparecerá si todavía no hay información", async () => {
    const utils = await abrir({ items: [] });
    expect(utils.getByText(/aparecerán aquí/)).toBeTruthy();
  });

  test("abre una categoría y permite gestionar lo propio", async () => {
    const acciones = { onCopiar: jest.fn(), onEditar: jest.fn(), onEliminar: jest.fn() };
    const utils = await abrir(acciones);
    expect(utils.queryByText("Reserva")).toBeNull();
    await presionar(utils, "repositorio-categoria-header-enlace");
    expect(utils.getByText("Ingreso a las 14")).toBeTruthy();
    await presionar(utils, "repositorio-copiar-1");
    await presionar(utils, "repositorio-editar-1");
    await presionar(utils, "repositorio-eliminar-1");
    expect(acciones.onCopiar).toHaveBeenCalledWith("https://hotel.test");
    expect(acciones.onEditar).toHaveBeenCalledWith(reserva);
    expect(acciones.onEliminar).toHaveBeenCalledWith(reserva);
    await presionar(utils, "repositorio-categoria-header-enlace");
    expect(utils.queryByText("Reserva")).toBeNull();
  });

  test("no permite editar ni eliminar lo que subió otra persona", async () => {
    const utils = await abrir({ items: [guia] });
    expect(utils.getByText("PRIVADO")).toBeTruthy();
    expect(utils.getByTestId("repositorio-copiar-2")).toBeTruthy();
    expect(utils.queryByTestId("repositorio-editar-2")).toBeNull();
    expect(utils.queryByTestId("repositorio-eliminar-2")).toBeNull();
  });

  test("muestra cuál se está eliminando", async () => {
    const utils = await abrir({ items: [reserva], eliminandoItemId: 1 });
    expect(utils.getByText("Eliminando...")).toBeTruthy();
  });

  test("busca información y limpia la búsqueda", async () => {
    const utils = await abrir();
    await fireEvent.changeText(utils.getByTestId("repositorio-buscador"), "guía");
    expect(await utils.findByText("Guía")).toBeTruthy();
    expect(utils.queryByText("Reserva")).toBeNull();

    await presionar(utils, "repositorio-buscador-limpiar");
    await fireEvent.changeText(utils.getByTestId("repositorio-buscador"), "zzz");
    expect(await utils.findByText('No se encontró información para "zzz".')).toBeTruthy();
    await presionar(utils, "repositorio-vacio-limpiar");
    expect(utils.getByTestId("repositorio-buscador").props.value).toBe("");
  });

  test("filtra por visibilidad y quita el filtro", async () => {
    const utils = await abrir();
    await presionar(utils, "repositorio-filtros-abrir");
    await presionar(utils, "repositorio-visibilidad-privados");
    expect(utils.getByText("Ver 1 ítem")).toBeTruthy();
    await presionar(utils, "repositorio-filtros-aplicar");
    expect(await utils.findByText("Guía")).toBeTruthy();
    expect(utils.queryByTestId("repositorio-categoria-header-enlace")).toBeNull();
    await presionar(utils, "repositorio-filtro-tag-visibilidad");
    expect(await utils.findByTestId("repositorio-categoria-header-enlace")).toBeTruthy();
  });

  test.each([
    ["privados", reserva, "No hay información privada."],
    ["publicos", guia, "No hay información pública."],
  ])("explica si el filtro %s quedó sin resultados", async (filtro, restante, mensaje) => {
    const utils = await abrir();
    await presionar(utils, "repositorio-filtros-abrir");
    await presionar(utils, `repositorio-visibilidad-${filtro}`);
    await presionar(utils, "repositorio-filtros-aplicar");
    await utils.rerender(<InformationByCategory items={[restante]} />);
    expect(await utils.findByText(mensaje)).toBeTruthy();
    await presionar(utils, "repositorio-vacio-limpiar");
    expect(await utils.findByText(restante.Titulo)).toBeTruthy();
  });

  test("filtra por varias categorías", async () => {
    const utils = await abrir();
    await presionar(utils, "repositorio-filtros-abrir");
    await presionar(utils, "repositorio-filtro-tipos");
    await presionar(utils, "repositorio-filter-direccion");
    await presionar(utils, "repositorio-filter-enlace");
    await presionar(utils, "repositorio-filter-transporte");
    await presionar(utils, "repositorio-types-done");
    expect(utils.getByText("2 seleccionados")).toBeTruthy();
    expect(utils.getByText("Ver 2 ítems")).toBeTruthy();
    await presionar(utils, "repositorio-filtros-aplicar");
    expect(await utils.findByText("Reserva")).toBeTruthy();
    expect(utils.getByText("Colectivo")).toBeTruthy();
    expect(utils.queryByTestId("repositorio-categoria-header-contacto")).toBeNull();

    await presionar(utils, "repositorio-filtro-tag-tipo-enlace");
    await waitFor(() => expect(utils.queryByText("Reserva")).toBeNull());
    expect(utils.getByText("Colectivo")).toBeTruthy();
  });

  test("evita filtros sin resultados y permite limpiarlos", async () => {
    const utils = await abrir();
    await presionar(utils, "repositorio-filtros-abrir");
    await presionar(utils, "repositorio-filtro-tipos");
    await presionar(utils, "repositorio-filter-enlace");
    await presionar(utils, "repositorio-types-clear");
    expect(utils.queryByTestId("repositorio-types-clear")).toBeNull();
    await presionar(utils, "repositorio-filter-enlace");
    await presionar(utils, "repositorio-types-back");
    await presionar(utils, "repositorio-visibilidad-privados");
    expect(utils.getByText("Sin resultados")).toBeTruthy();
    await presionar(utils, "repositorio-filtros-limpiar");
    expect(utils.getByText("Ver 3 ítems")).toBeTruthy();
    await presionar(utils, "repositorio-filtros-cerrar");
    expect(utils.queryByTestId("repositorio-filtros-aplicar")).toBeNull();
  });

  test("lleva la tarjeta a la vista al enfocar el buscador", async () => {
    const scroll = {};
    const tarjeta = {};
    const utils = await abrir({
      scrollRef: { current: scroll },
      cardRef: { current: tarjeta },
    });
    await fireEvent(utils.getByTestId("repositorio-buscador"), "focus");
    await waitFor(() =>
      expect(centerInScroll).toHaveBeenCalledWith(scroll, tarjeta, expect.any(Object))
    );
  });
});