import { fireEvent, render } from "@testing-library/react-native";

import ResultadosVotacion from "../components/trip/ResultadosVotacion";

function crearResultados(cambios = {}) {
  return {
    Estado: "cerrada",
    Tipo: "opcion_unica",
    TotalVotos: 4,
    TotalVotantes: 4,
    Empate: false,
    IdPropuestasGanadoras: [1],
    MisPropuestas: [1],
    Resultados: [
      { IdPropuesta: 1, Texto: "Museo", Votos: 2, Porcentaje: 50, Votantes: [] },
      { IdPropuesta: 2, Texto: "Parque", Votos: 2, Porcentaje: 50, Votantes: [] },
      { IdPropuesta: 3, Texto: "Mercado", Votos: 0, Porcentaje: 0, Votantes: [] },
    ],
    ...cambios,
  };
}

function crearVotacion(cambios = {}) {
  return { EsDeSugerencias: true, EstadoResolucion: null, ...cambios };
}

describe("cambiar el voto", () => {
  it("en opción única marca el voto actual y permite elegir otra opción", async () => {
    const onElegirOpcion = jest.fn();
    const utils = await render(
      <ResultadosVotacion
        resultados={crearResultados({ Estado: "abierta" })}
        mostrarGanador={false}
        onElegirOpcion={onElegirOpcion}
      />
    );

    expect(utils.getByTestId("opcion-voto-1")).toBeChecked();
    expect(utils.getByTestId("opcion-voto-2")).not.toBeChecked();
    expect(utils.getByText("Tocá otra opción para cambiar tu voto")).toBeTruthy();
    expect(utils.queryByText("✓ Tu voto")).toBeNull();

    await fireEvent.press(utils.getByTestId("opcion-voto-2"));
    expect(onElegirOpcion).toHaveBeenCalledWith(2);
  });

  it("en opción múltiple explica si se suma o se quita cada opción", async () => {
    const utils = await render(
      <ResultadosVotacion
        resultados={crearResultados({ Estado: "abierta", Tipo: "opcion_multiple" })}
        mostrarGanador={false}
        onElegirOpcion={jest.fn()}
      />
    );

    expect(utils.getByText("Tocá una opción para sumarla o quitarla")).toBeTruthy();
    expect(utils.getByTestId("opcion-voto-1").props.accessibilityHint).toBe(
      "Quita esta opción de tu voto"
    );
    expect(utils.getByTestId("opcion-voto-2").props.accessibilityHint).toBe(
      "Suma esta opción a tu voto"
    );
  });

  it("bloquea las opciones mientras guarda el cambio", async () => {
    const onElegirOpcion = jest.fn();
    const utils = await render(
      <ResultadosVotacion
        resultados={crearResultados({ Estado: "abierta" })}
        mostrarGanador={false}
        onElegirOpcion={onElegirOpcion}
        cambiandoVoto
      />
    );
    await fireEvent.press(utils.getByTestId("opcion-voto-2"));
    expect(onElegirOpcion).not.toHaveBeenCalled();
  });

  it("no permite cambiar el voto de una votación cerrada", async () => {
    const utils = await render(
      <ResultadosVotacion resultados={crearResultados()} onElegirOpcion={jest.fn()} />
    );
    expect(utils.queryByTestId("opcion-voto-2")).toBeNull();
    expect(utils.getByText("✓ Tu voto")).toBeTruthy();
  });
});

describe("resolución de votaciones de sugerencias", () => {
  it.each([
    [null, /Procesando el resultado de la votación/],
    ["incorporada", "La propuesta ganadora se agregó al itinerario."],
    ["sin_votos", /Como nadie votó, las sugerencias volvieron a quedar pendientes/],
    ["dia_inexistente", /ese día ya no está en el cronograma/],
    ["empate_vencido", /No se eligió una ganadora a tiempo/],
  ])("informa la resolución %s", async (estado, mensaje) => {
    const utils = await render(
      <ResultadosVotacion
        resultados={crearResultados()}
        votacion={crearVotacion({ EstadoResolucion: estado })}
      />
    );
    expect(utils.getByText(mensaje)).toBeTruthy();
  });

  it("informa la resolución aunque nadie haya votado", async () => {
    const utils = await render(
      <ResultadosVotacion
        resultados={crearResultados({ TotalVotos: 0 })}
        votacion={crearVotacion({ EstadoResolucion: "sin_votos" })}
      />
    );
    expect(utils.getByText("Esta votación finalizó sin votos registrados.")).toBeTruthy();
    expect(utils.getByText(/Como nadie votó/)).toBeTruthy();
  });

  it("reconoce las sugerencias por sus propuestas o resultados", async () => {
    const utils = await render(
      <ResultadosVotacion
        resultados={crearResultados()}
        votacion={{ Propuestas: [{ IdSugerenciaActividad: 31 }] }}
      />
    );
    expect(utils.getByText(/Procesando el resultado/)).toBeTruthy();

    const resultados = crearResultados();
    resultados.Resultados[0].IdSugerenciaActividad = 31;
    await utils.rerender(<ResultadosVotacion resultados={resultados} />);
    expect(utils.getByText(/Procesando el resultado/)).toBeTruthy();
  });

  it("no informa una resolución si no corresponde", async () => {
    const utils = await render(<ResultadosVotacion resultados={crearResultados()} />);
    expect(utils.queryByText(/Procesando el resultado/)).toBeNull();

    await utils.rerender(
      <ResultadosVotacion
        resultados={crearResultados({ Estado: "cancelada" })}
        votacion={crearVotacion()}
      />
    );
    expect(utils.queryByText(/Procesando el resultado/)).toBeNull();

    await utils.rerender(
      <ResultadosVotacion
        resultados={crearResultados()}
        votacion={crearVotacion()}
        mostrarGanador={false}
      />
    );
    expect(utils.queryByText(/Procesando el resultado/)).toBeNull();
  });
});

describe("desempate", () => {
  const resultados = crearResultados({ Empate: true, IdPropuestasGanadoras: [1, 2] });
  const votacion = crearVotacion({
    EstadoResolucion: "empate",
    IdPropuestasEmpatadas: [1, 2],
    FechaLimiteDesempate: "2099-06-15T15:00:00Z",
  });

  it("informa a los demás que decide quien creó la votación", async () => {
    const utils = await render(<ResultadosVotacion resultados={resultados} votacion={votacion} />);
    expect(utils.getByText(/Quien creó la votación tiene que elegir/)).toBeTruthy();
    expect(utils.queryByTestId("elegir-ganadora-1")).toBeNull();
  });

  it("permite al creador elegir solo entre las empatadas", async () => {
    const onElegirGanadora = jest.fn();
    const utils = await render(
      <ResultadosVotacion
        resultados={resultados}
        votacion={votacion}
        puedeDesempatar
        onElegirGanadora={onElegirGanadora}
      />
    );
    expect(utils.getByTestId("elegir-ganadora-1")).toBeTruthy();
    expect(utils.queryByTestId("elegir-ganadora-3")).toBeNull();

    await fireEvent.press(utils.getByTestId("elegir-ganadora-2"));
    expect(onElegirGanadora).toHaveBeenCalledWith(resultados.Resultados[1]);
  });

  it("no permite elegir dos veces mientras guarda", async () => {
    const onElegirGanadora = jest.fn();
    const utils = await render(
      <ResultadosVotacion
        resultados={resultados}
        votacion={votacion}
        puedeDesempatar
        eligiendo
        onElegirGanadora={onElegirGanadora}
      />
    );
    await fireEvent.press(utils.getByTestId("elegir-ganadora-2"));
    expect(onElegirGanadora).not.toHaveBeenCalled();
    expect(utils.queryByText("Agregar")).toBeNull();
  });

  it("no permite desempatar después del plazo", async () => {
    const utils = await render(
      <ResultadosVotacion
        resultados={resultados}
        votacion={{ ...votacion, FechaLimiteDesempate: "2020-01-01T00:00:00Z" }}
        puedeDesempatar
      />
    );
    expect(utils.getByText(/No se eligió una ganadora a tiempo/)).toBeTruthy();
    expect(utils.queryByTestId("elegir-ganadora-1")).toBeNull();
  });
});

describe("detalle de los votos", () => {
  it("muestra el título, la ganadora y las iniciales de los votantes", async () => {
    const resultados = crearResultados({
      TotalVotantes: 2,
      Resultados: [
        {
          IdPropuesta: 1,
          Texto: "Museo",
          Votos: 1,
          Porcentaje: 100,
          Votantes: [
            { IdUsuario: 10, NombreCompleto: "Ana López", FechaVoto: "fecha inválida" },
            { IdUsuario: 11, NombreCompleto: null, FechaVoto: null },
          ],
        },
      ],
    });
    const utils = await render(
      <ResultadosVotacion resultados={resultados} titulo="¿Qué hacemos?" />
    );
    await fireEvent.press(utils.getByText("Ver votos"));

    expect(await utils.findByText("¿Qué hacemos?")).toBeTruthy();
    expect(utils.getByText("2 personas votaron")).toBeTruthy();
    expect(utils.getByText("1 voto ★")).toBeTruthy();
    expect(utils.getByText("ÚNICA")).toBeTruthy();
    expect(utils.getByText("A")).toBeTruthy();
    expect(utils.getByText("?")).toBeTruthy();
  });
});