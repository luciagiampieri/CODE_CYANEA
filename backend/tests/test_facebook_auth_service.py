import importlib
import logging
from types import SimpleNamespace

import httpx
import pytest
from fastapi import HTTPException

from app.core.security import hash_password
from app.models.usuario import Usuario

modulo = importlib.import_module("app.services.auth.facebook_auth_service")

TOKEN = "token-usuario"
SECRETO = "secreto-app"
VALIDO = (200, {"data": {"is_valid": True, "app_id": 123}})
PERFIL = {
    "id": 456,
    "email": " Ana.Gomez@Mail.com ",
    "name": "Ana Gómez",
    "first_name": "Ana",
    "last_name": "Gómez",
    "picture": {"data": {"url": "https://foto.facebook/ana.jpg"}},
}


class HttpFalso:
    def __init__(self):
        self.respuestas = []
        self.llamadas = []

    def get(self, url, **opciones):
        self.llamadas.append((url, opciones))
        respuesta = self.respuestas.pop(0)
        if isinstance(respuesta, Exception):
            raise respuesta
        estado, cuerpo = respuesta
        solicitud = httpx.Request("GET", url, params=opciones.get("params"))
        return httpx.Response(estado, json=cuerpo, request=solicitud)


@pytest.fixture()
def http(monkeypatch):
    falso = HttpFalso()
    monkeypatch.setattr(modulo.httpx, "get", falso.get)
    monkeypatch.setattr(
        modulo,
        "settings",
        SimpleNamespace(
            facebook_auth_enabled=True,
            facebook_app_id="123",
            facebook_app_secret=SECRETO,
        ),
    )
    return falso


@pytest.fixture()
def servicio():
    return modulo.FacebookAuthService()


def _identidad(**cambios):
    datos = {
        "id": "456",
        "email": "ana.gomez@mail.com",
        "name": "Ana Gómez",
        "first_name": "Ana",
        "last_name": "Gómez",
        "picture": "https://foto.facebook/ana.jpg",
    }
    return modulo.FacebookIdentity(**{**datos, **cambios})


@pytest.mark.parametrize(
    "habilitado, app_id, secreto, codigo",
    [
        (False, "123", SECRETO, 503),
        (True, None, SECRETO, 500),
        (True, "123", None, 500),
    ],
)
def test_no_consulta_a_facebook_sin_configuracion(
    http, servicio, monkeypatch, habilitado, app_id, secreto, codigo
):
    monkeypatch.setattr(
        modulo,
        "settings",
        SimpleNamespace(
            facebook_auth_enabled=habilitado,
            facebook_app_id=app_id,
            facebook_app_secret=secreto,
        ),
    )
    with pytest.raises(HTTPException) as error:
        servicio.verify_access_token(TOKEN)
    assert error.value.status_code == codigo
    assert http.llamadas == []


def test_acepta_un_token_valido(http, servicio):
    http.respuestas = [VALIDO, (200, PERFIL)]
    assert servicio.verify_access_token(TOKEN) == _identidad()
    assert http.llamadas[0][1]["params"] == {
        "input_token": TOKEN,
        "access_token": f"123|{SECRETO}",
    }
    assert http.llamadas[1][1]["params"]["access_token"] == TOKEN


def test_acepta_un_perfil_sin_correo_ni_foto(http, servicio):
    http.respuestas = [VALIDO, (200, {"id": "456", "name": "Ana Gómez"})]
    identidad = servicio.verify_access_token(TOKEN)
    assert identidad == _identidad(email=None, first_name="", last_name="", picture=None)


@pytest.mark.parametrize(
    "datos",
    [
        {"is_valid": False, "app_id": 123},
        {"is_valid": True, "app_id": 999},
        {},
    ],
)
def test_rechaza_un_token_invalido_o_de_otra_app(http, servicio, datos):
    http.respuestas = [(200, {"data": datos})]
    with pytest.raises(HTTPException) as error:
        servicio.verify_access_token(TOKEN)
    assert error.value.status_code == 401
    assert len(http.llamadas) == 1


@pytest.mark.parametrize(
    "respuestas",
    [
        [httpx.ConnectError("sin red")],
        [VALIDO, httpx.ConnectError("sin red")],
        [VALIDO, (200, {"name": "Sin identificador"})],
    ],
)
def test_rechaza_el_ingreso_si_no_puede_validar_la_identidad(http, servicio, respuestas):
    http.respuestas = list(respuestas)
    with pytest.raises(HTTPException) as error:
        servicio.verify_access_token(TOKEN)
    assert error.value.status_code == 401


@pytest.mark.parametrize("respuestas", [[(400, {})], [VALIDO, (400, {})]])
def test_no_registra_el_token_ni_el_secreto(http, servicio, caplog, respuestas):
    caplog.set_level(logging.INFO, logger=modulo.__name__)
    http.respuestas = list(respuestas)
    with pytest.raises(HTTPException) as error:
        servicio.verify_access_token(TOKEN)
    assert error.value.status_code == 401
    assert TOKEN not in caplog.text
    assert SECRETO not in caplog.text


def test_encuentra_la_cuenta_vinculada(db_session, servicio, usuario_facebook):
    encontrado = servicio.find_existing_user(
        db_session, _identidad(id=usuario_facebook.FacebookId, email="otro@mail.com")
    )
    assert encontrado.IdUsuario == usuario_facebook.IdUsuario


def test_busca_por_correo_si_la_cuenta_no_esta_vinculada(db_session, servicio, usuario_activo):
    encontrado = servicio.find_existing_user(db_session, _identidad(email=usuario_activo.Email))
    assert encontrado.IdUsuario == usuario_activo.IdUsuario


@pytest.mark.parametrize("email", ["nueva@mail.com", None])
def test_no_crea_una_cuenta_al_buscar(db_session, servicio, email):
    assert servicio.find_existing_user(db_session, _identidad(email=email)) is None
    assert db_session.query(Usuario).count() == 0


def test_crea_una_cuenta_confirmada(db_session, servicio):
    usuario = servicio.create_user_from_facebook(db_session, _identidad())
    assert usuario.IdUsuario is not None
    assert (usuario.Nombre, usuario.Apellido) == ("Ana", "Gómez")
    assert usuario.NombreUsuario == "anagomez"
    assert usuario.Email == "ana.gomez@mail.com"
    assert usuario.FacebookId == "456"
    assert usuario.ProveedorAutenticacion == "facebook"
    assert usuario.FotoUrl == "https://foto.facebook/ana.jpg"
    assert usuario.EmailConfirmado is True
    assert usuario.HashedPassword


def test_no_crea_una_cuenta_sin_correo(db_session, servicio):
    with pytest.raises(HTTPException) as error:
        servicio.create_user_from_facebook(db_session, _identidad(email=None))
    assert error.value.status_code == 400
    assert db_session.query(Usuario).count() == 0


def test_no_crea_una_cuenta_con_un_correo_registrado(db_session, servicio, usuario_activo):
    with pytest.raises(HTTPException) as error:
        servicio.create_user_from_facebook(db_session, _identidad(email=usuario_activo.Email))
    assert error.value.status_code == 409
    assert db_session.query(Usuario).count() == 1


def test_genera_un_nombre_de_usuario_libre_sin_distinguir_mayusculas(db_session, servicio):
    db_session.add(
        Usuario(
            Nombre="Otra",
            Apellido="Persona",
            NombreUsuario="AnaGomez",
            Email="otra@test.com",
            HashedPassword=hash_password("Password123!"),
            Activo=True,
            EmailConfirmado=True,
        )
    )
    db_session.commit()
    usuario = servicio.create_user_from_facebook(db_session, _identidad())
    assert usuario.NombreUsuario == "anagomez1"


@pytest.mark.parametrize(
    "nombre, esperado",
    [
        ("Ana", ("Ana", "")),
        ("Ana María López", ("Ana", "María López")),
        ("", ("ana.gomez", "")),
    ],
)
def test_resuelve_el_nombre_con_datos_incompletos(servicio, nombre, esperado):
    identidad = _identidad(first_name="", last_name="", name=nombre)
    assert servicio._resolve_names(identidad) == esperado