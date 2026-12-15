import importlib
from datetime import date
from types import SimpleNamespace

import pytest

from app.models import CategoriaDocumento, DocumentoViaje

modulo = importlib.import_module("app.services.comprobante_gasto")

FECHA = date(2026, 12, 5)


@pytest.fixture(autouse=True)
def sin_categorias(db_session):
    db_session.query(CategoriaDocumento).delete()
    db_session.commit()


@pytest.fixture()
def almacenamiento(monkeypatch):
    subidos = []

    def subir(archivo, ruta):
        subidos.append(
            {
                "nombre": archivo.filename,
                "mime": archivo.content_type,
                "contenido": archivo.file.read(),
                "ruta": ruta,
            }
        )
        return f"https://storage.test/{len(subidos)}"

    monkeypatch.setattr(modulo, "subir_documento", subir)
    return subidos


@pytest.fixture()
def gasto(viaje_con_admin):
    viaje, _ = viaje_con_admin
    return SimpleNamespace(
        IdViaje=viaje.IdViaje,
        Nombre="Cena / bar",
        FechaGasto=FECHA,
        IdDocumentoComprobante=None,
    )


def _crear_categoria(db_session, nombre, es_sistema, activo=True):
    categoria = CategoriaDocumento(
        Nombre=nombre, Icono="receipt", Activo=activo, EsSistema=es_sistema
    )
    db_session.add(categoria)
    db_session.commit()
    return categoria


@pytest.mark.parametrize(
    "original, esperado",
    [
        ("Cena / bar\\playa", "Cena - bar-playa"),
        ("  Taxi   #1 🚕 ", "Taxi 1"),
        ("Café (2), S.A.", "Café (2), S.A."),
        ("###", "Gasto"),
        ("", "Gasto"),
        (None, "Gasto"),
    ],
)
def test_limpia_el_nombre_del_gasto(original, esperado):
    assert modulo.sanitizar_texto(original) == esperado


@pytest.mark.parametrize(
    "nombre, esperado",
    [
        ("Cena", "Cena"),
        ("a" * 150, "a" * 100),
        ("a" * 99 + " b", "a" * 99),
    ],
)
def test_arma_el_nombre_del_comprobante(nombre, esperado):
    assert modulo.construir_nombre_base(nombre, FECHA) == f"Comprobante - {esperado} - 05-12-2026"


def test_crea_la_categoria_una_sola_vez(db_session):
    primera = modulo.obtener_o_crear_categoria(db_session)
    segunda = modulo.obtener_o_crear_categoria(db_session)
    assert primera.Nombre == "Comprobantes"
    assert primera.Activo is True
    assert primera.EsSistema is True
    assert segunda.IdCategoriaDocumento == primera.IdCategoriaDocumento
    assert db_session.query(CategoriaDocumento).count() == 1


def test_usa_la_categoria_de_sistema_aunque_este_renombrada(db_session):
    _crear_categoria(db_session, "Comprobantes", es_sistema=False)
    renombrada = _crear_categoria(db_session, "Recibos", es_sistema=True)
    encontrada = modulo.obtener_o_crear_categoria(db_session)
    assert encontrada.IdCategoriaDocumento == renombrada.IdCategoriaDocumento


def test_reactiva_la_categoria_existente_y_la_marca_como_sistema(db_session):
    existente = _crear_categoria(db_session, "Comprobantes", es_sistema=False, activo=False)
    encontrada = modulo.obtener_o_crear_categoria(db_session)
    assert encontrada.IdCategoriaDocumento == existente.IdCategoriaDocumento
    assert encontrada.EsSistema is True
    assert encontrada.Activo is True


@pytest.mark.parametrize(
    "mime, extension",
    [("image/jpeg", ".jpg"), ("image/png", ".png"), ("application/pdf", ".pdf")],
)
def test_guarda_el_comprobante_y_lo_asocia_al_gasto(
    db_session, usuario_activo, gasto, almacenamiento, mime, extension
):
    documento = modulo.guardar_comprobante(db_session, gasto, usuario_activo, b"contenido", mime)
    nombre = f"Comprobante - Cena - bar - 05-12-2026{extension}"

    assert almacenamiento == [
        {
            "nombre": nombre,
            "mime": mime,
            "contenido": b"contenido",
            "ruta": f"viajes/{gasto.IdViaje}/Comprobantes/{nombre}",
        }
    ]
    assert documento.IdDocumento is not None
    assert documento.IdViaje == gasto.IdViaje
    assert documento.IdUsuarioSubida == usuario_activo.IdUsuario
    assert documento.NombreArchivo == nombre
    assert documento.UrlArchivo == "https://storage.test/1"
    assert documento.TamanoBytes == 9
    assert documento.EsPublico is True
    assert gasto.IdDocumentoComprobante == documento.IdDocumento


def test_numera_los_comprobantes_con_el_mismo_nombre(
    db_session, usuario_activo, gasto, almacenamiento
):
    nombres = [
        modulo.guardar_comprobante(
            db_session, gasto, usuario_activo, b"contenido", "application/pdf"
        ).NombreArchivo
        for _ in range(3)
    ]
    base = "Comprobante - Cena - bar - 05-12-2026"
    assert nombres == [f"{base}.pdf", f"{base} (2).pdf", f"{base} (3).pdf"]


def test_no_asocia_un_comprobante_si_falla_la_subida(
    db_session, usuario_activo, gasto, monkeypatch
):
    def fallar(archivo, ruta):
        raise RuntimeError("sin servicio")

    monkeypatch.setattr(modulo, "subir_documento", fallar)
    with pytest.raises(RuntimeError):
        modulo.guardar_comprobante(db_session, gasto, usuario_activo, b"contenido", "image/png")
    assert gasto.IdDocumentoComprobante is None
    assert db_session.query(DocumentoViaje).count() == 0