import asyncio
import importlib
from decimal import Decimal
from types import SimpleNamespace

import pytest

modulo = importlib.import_module("app.services.activity_ai.processing")
busqueda = importlib.import_module("app.services.place_search")

CENTRO = (-31.4, -64.2)


def _reglas(**cambios):
    datos = {
        "franja_inicio": 540,
        "franja_fin": 1200,
        "actividades": [],
        "place_ids_excluidos": set(),
        "presupuesto_maximo": None,
        "puntos_referencia": [],
        "max_km": 5,
        "max_resultados": 3,
        "destino_nombre": "Córdoba",
        "centro_busqueda": CENTRO,
    }
    return modulo.ReglasValidacion(**{**datos, **cambios})


def _item(**cambios):
    datos = {
        "nombre": "Visita al museo",
        "descripcion": "Recorrido por la muestra",
        "lugar_nombre": "Museo Caraffa",
        "motivo": "Les gusta el arte",
        "hora_inicio": "10:00",
        "hora_fin": "11:30",
        "costo_estimado_ars": Decimal("1000"),
    }
    return SimpleNamespace(**{**datos, **cambios})


def _lugar(**cambios):
    datos = {
        "place_id": "google:caraffa",
        "nombre": "Museo Caraffa",
        "direccion": "Av. Poeta Lugones 411",
        "lat": CENTRO[0],
        "lng": CENTRO[1],
    }
    return modulo.LugarEncontrado(**{**datos, **cambios})


class BuscadorFalso:
    def __init__(self, *lugares, por_consulta=None):
        self.lugares = list(lugares)
        self.por_consulta = por_consulta or {}
        self.llamadas = []

    async def __call__(self, consulta, centro, radio):
        self.llamadas.append((consulta, centro, radio))
        resultado = self.por_consulta.get(consulta, self.lugares)
        if isinstance(resultado, Exception):
            raise resultado
        return resultado


def _filtrar(items, buscador, reglas=None, segundos=5):
    respuesta = SimpleNamespace(sugerencias=items)
    return asyncio.run(
        modulo.filtrar_sugerencias(respuesta, reglas or _reglas(), buscador, segundos)
    )


def test_rechaza_una_respuesta_con_formato_invalido():
    with pytest.raises(modulo.SuggestionError):
        modulo.validar_esquema({"sugerencias": "no es una lista"})


@pytest.mark.parametrize(
    "original, esperado",
    [("google:abc", "abc"), (" abc ", "abc"), ("", ""), (None, "")],
)
def test_normaliza_el_identificador_del_lugar(original, esperado):
    assert modulo.normalizar_id(original) == esperado


def test_calcula_la_distancia_entre_dos_puntos():
    assert modulo.distancia_km(0, 0, 0, 0) == 0
    assert modulo.distancia_km(0, 0, 0, 1) == pytest.approx(111.19, abs=0.1)


@pytest.mark.parametrize(
    "a, b, esperado",
    [
        ("Café París", "cafe paris", 1.0),
        ("MALBA", "Museo de Arte Latinoamericano de Buenos Aires", 1.0),
        ("Museo de Arte Latinoamericano de Buenos Aires", "MALBA", 1.0),
        ("MA", "Museo de Arte", 0.0),
        ("Parque Sarmiento", "Catedral", 0.0),
        ("", "Catedral", 0.0),
        ("de la", "Catedral", 0.0),
    ],
)
def test_compara_los_nombres_de_los_lugares(a, b, esperado):
    assert modulo.similitud_nombres(a, b) == esperado


def test_completa_una_sugerencia_valida_con_los_datos_de_google():
    buscador = BuscadorFalso(
        _lugar(sitio_web="https://museo.test", foto_ref="places/caraffa/photos/1")
    )
    resultado = _filtrar(
        [
            _item(
                nombre="  Visita   al museo ",
                descripcion=" Recorrido  guiado ",
                costo_estimado_ars=Decimal("1000.005"),
            )
        ],
        buscador,
    )

    assert resultado == [
        modulo.SugerenciaValida(
            nombre="Visita al museo",
            descripcion="Recorrido guiado",
            inicio=600,
            fin=690,
            costo=Decimal("1000.01"),
            motivo="Les gusta el arte",
            lugar_pedido="Museo Caraffa",
            place_id="google:caraffa",
            lugar_nombre="Museo Caraffa",
            direccion="Av. Poeta Lugones 411",
            lat=CENTRO[0],
            lng=CENTRO[1],
            sitio_web="https://museo.test",
            foto_ref="places/caraffa/photos/1",
        )
    ]
    assert buscador.llamadas == [("Museo Caraffa, Córdoba", CENTRO, 5000)]


@pytest.mark.parametrize(
    "cambios",
    [
        {"nombre": "   "},
        {"lugar_nombre": "   "},
        {"motivo": "   "},
        {"hora_inicio": "sin hora"},
        {"hora_fin": "sin hora"},
        {"hora_inicio": "12:00", "hora_fin": "11:00"},
        {"hora_inicio": "08:00", "hora_fin": "10:00"},
        {"hora_inicio": "19:00", "hora_fin": "21:00"},
        {"costo_estimado_ars": None},
        {"costo_estimado_ars": Decimal("Infinity")},
        {"costo_estimado_ars": Decimal("-1")},
        {"costo_estimado_ars": Decimal("10000000000")},
    ],
)
def test_descarta_una_sugerencia_invalida_sin_consultar_google(cambios):
    buscador = BuscadorFalso(_lugar())
    assert _filtrar([_item(**cambios)], buscador) == []
    assert buscador.llamadas == []


@pytest.mark.parametrize("diferencia, cantidad", [(-1, 0), (0, 1)])
def test_respeta_la_duracion_minima(diferencia, cantidad):
    fin = 600 + modulo.MIN_DURACION_MINUTOS + diferencia
    item = _item(hora_fin=f"{fin // 60:02d}:{fin % 60:02d}")
    assert len(_filtrar([item], BuscadorFalso(_lugar()))) == cantidad


def test_descarta_una_sugerencia_que_pisa_una_actividad_del_dia():
    reglas = _reglas(actividades=[modulo.ActividadDia("Desayuno", 630, 660)])
    assert _filtrar([_item()], BuscadorFalso(_lugar()), reglas) == []


@pytest.mark.parametrize("costo, cantidad", [("1000", 1), ("1000.01", 0)])
def test_respeta_el_presupuesto_del_grupo(costo, cantidad):
    reglas = _reglas(presupuesto_maximo=Decimal("1000"))
    items = [_item(costo_estimado_ars=Decimal(costo))]
    assert len(_filtrar(items, BuscadorFalso(_lugar()), reglas)) == cantidad


def test_no_consulta_google_si_no_se_piden_resultados():
    buscador = BuscadorFalso(_lugar())
    assert _filtrar([_item()], buscador, _reglas(max_resultados=0)) == []
    assert buscador.llamadas == []


@pytest.mark.parametrize(
    "lugares",
    [
        [],
        [_lugar(nombre="Catedral")],
        [_lugar(direccion="")],
        [_lugar(lat=-32.4)],
    ],
)
def test_descarta_una_sugerencia_sin_un_lugar_adecuado(lugares):
    reglas = _reglas(puntos_referencia=[CENTRO])
    assert _filtrar([_item()], BuscadorFalso(*lugares), reglas) == []


def test_elige_el_lugar_que_mejor_coincide():
    buscador = BuscadorFalso(_lugar(place_id="otro", nombre="Catedral"), _lugar())
    assert _filtrar([_item()], buscador)[0].place_id == "google:caraffa"


def test_prueba_el_siguiente_lugar_si_el_primero_no_sirve():
    buscador = BuscadorFalso(
        _lugar(place_id="sin-direccion", direccion=""),
        _lugar(place_id="lejano", lat=-32.4),
        _lugar(place_id="correcto"),
    )
    resultado = _filtrar([_item()], buscador, _reglas(puntos_referencia=[CENTRO]))
    assert [sugerencia.place_id for sugerencia in resultado] == ["correcto"]


def test_alcanza_con_estar_cerca_de_una_actividad():
    reglas = _reglas(puntos_referencia=[(-32.4, -64.2), CENTRO])
    assert len(_filtrar([_item()], BuscadorFalso(_lugar()), reglas)) == 1


def test_un_error_de_google_no_afecta_a_las_demas_sugerencias():
    buscador = BuscadorFalso(
        _lugar(), por_consulta={"Catedral, Córdoba": RuntimeError("sin servicio")}
    )
    resultado = _filtrar([_item(lugar_nombre="Catedral"), _item()], buscador)
    assert [sugerencia.lugar_nombre for sugerencia in resultado] == ["Museo Caraffa"]


def test_descarta_una_sugerencia_si_google_demora_demasiado():
    async def buscador_lento(consulta, centro, radio):
        await asyncio.sleep(5)
        return [_lugar()]

    assert _filtrar([_item()], buscador_lento, segundos=0.01) == []


def test_descarta_un_lugar_que_ya_esta_en_el_viaje():
    reglas = _reglas(place_ids_excluidos={"caraffa"})
    assert _filtrar([_item()], BuscadorFalso(_lugar()), reglas) == []


def test_no_repite_un_lugar_en_la_misma_tanda():
    items = [_item(nombre="Primera"), _item(nombre="Segunda")]
    resultado = _filtrar(items, BuscadorFalso(_lugar()))
    assert [sugerencia.nombre for sugerencia in resultado] == ["Primera"]


def test_permite_alternativas_en_el_mismo_horario_y_respeta_el_maximo():
    nombres = ["Museo Caraffa", "Catedral", "Parque Sarmiento"]
    buscador = BuscadorFalso(
        por_consulta={
            f"{nombre}, Córdoba": [_lugar(place_id=nombre, nombre=nombre)] for nombre in nombres
        }
    )
    resultado = _filtrar(
        [_item(lugar_nombre=nombre) for nombre in nombres], buscador, _reglas(max_resultados=2)
    )
    assert [sugerencia.lugar_nombre for sugerencia in resultado] == nombres[:2]


@pytest.fixture()
def google(monkeypatch):
    estado = SimpleNamespace(datos={"places": []}, lugares=[], pedidos=[])

    async def buscar(payload, *, field_mask):
        estado.pedidos.append((payload, field_mask))
        return estado.datos

    monkeypatch.setattr(busqueda, "_google_places_text_search", buscar)
    monkeypatch.setattr(busqueda, "_parse_google_places_results", lambda datos: estado.lugares)
    return estado


def _resultado_google(**cambios):
    datos = {
        "place_id": "google:1",
        "name": "Museo Caraffa",
        "address": "Av. Poeta Lugones 411",
        "lat": CENTRO[0],
        "lng": CENTRO[1],
        "category": "museo",
    }
    return SimpleNamespace(**{**datos, **cambios})


@pytest.mark.parametrize("radio, esperado", [(10, 1000), (5000, 5000), (90000, 50000)])
def test_busca_alrededor_del_centro_con_un_radio_permitido(google, radio, esperado):
    assert asyncio.run(modulo.buscar_lugares_google("Museo", CENTRO, radio)) == []
    payload, campos = google.pedidos[0]
    assert payload["textQuery"] == "Museo"
    assert payload["locationBias"]["circle"] == {
        "center": {"latitude": CENTRO[0], "longitude": CENTRO[1]},
        "radius": esperado,
    }
    assert "places.websiteUri" in campos


def test_busca_sin_centro_y_tolera_una_respuesta_vacia(google):
    google.datos = {"places": None}
    assert asyncio.run(modulo.buscar_lugares_google("Museo", None, 5000)) == []
    assert "locationBias" not in google.pedidos[0][0]


def test_descarta_lugares_sin_ubicacion_o_direccion(google):
    google.lugares = [
        _resultado_google(lat=None),
        _resultado_google(lng=None),
        _resultado_google(address=None),
        _resultado_google(address=" museo caraffa "),
        _resultado_google(place_id="google:valido"),
    ]
    resultado = asyncio.run(modulo.buscar_lugares_google("Museo", CENTRO, 5000))
    assert [lugar.place_id for lugar in resultado] == ["google:valido"]


@pytest.mark.parametrize(
    "crudo, sitio, foto",
    [
        (
            {"websiteUri": "https://museo.test", "photos": [{"name": "foto-1"}]},
            "https://museo.test",
            "foto-1",
        ),
        ({"websiteUri": "javascript:alert(1)", "photos": []}, None, None),
        ({"websiteUri": 123, "photos": ["invalida"]}, None, None),
        ({"photos": [{"name": 123}]}, None, None),
        (
            {"websiteUri": "https://" + "a" * 600, "photos": [{"name": "f" * 600}]},
            "https://" + "a" * 492,
            "f" * 500,
        ),
    ],
)
def test_conserva_solo_sitios_y_fotos_validos(google, crudo, sitio, foto):
    google.datos = {"places": [{"id": "1", **crudo}]}
    google.lugares = [_resultado_google()]
    resultado = asyncio.run(modulo.buscar_lugares_google("Museo", CENTRO, 5000))
    assert (resultado[0].sitio_web, resultado[0].foto_ref) == (sitio, foto)