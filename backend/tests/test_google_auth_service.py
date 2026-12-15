import importlib
import logging
from types import SimpleNamespace

import httpx
import pytest
from fastapi import HTTPException

from app.core.security import hash_password
from app.models.usuario import Usuario

modulo = importlib.import_module("app.services.auth.google_auth_service")

CLIENTE = "cliente-cyanea"
TOKEN = "token-secreto"
DATOS_ID = {
    "aud": CLIENTE,
    "iss": "https://accounts.google.com",
    "sub": "google-1",
    "email": " Ana.Gomez@Gmail.com ",
    "email_verified": "true",
    "given_name": "Ana",
    "family_name": "Gómez",
    "name": "Ana Gómez",
    "picture": "https://foto.google/ana.jpg",
}
DATOS_USUARIO = {
    "sub": "google-1",
    "email": "ana.gomez@gmail.com",
    "email_verified": True,
    "given_name": "Ana",
    "family_name": "Gómez",
    "name": "Ana Gómez",
}
RECHAZO = (400, {"error": "invalid_token"})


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
        if cuerpo is None:
            return httpx.Response(estado, request=solicitud)
        return httpx.Response(estado, json=cuerpo, request=solicitud)


@pytest.fixture()
def http(monkeypatch):
    falso = HttpFalso()
    monkeypatch.setattr(modulo.httpx, "get", falso.get)
    monkeypatch.setattr(
        modulo,
        "settings",
        SimpleNamespace(google_auth_enabled=True, google_client_ids=[CLIENTE]),
    )
    return falso


@pytest.fixture()
def servicio():
    return modulo.GoogleAuthService()


def _identidad(**cambios):
    datos = {
        "sub": "google-1",
        "email": "ana.gomez@gmail.com",
        "email_verified": True,
        "given_name": "Ana",
        "family_name": "Gómez",
        "name": "Ana Gómez",
        "picture": "https://foto.google/ana.jpg",
    }
    return modulo.GoogleIdentity(**{**datos, **cambios})


def _crear_usuario(db_session, nombre_usuario, email):
    usuario = Usuario(
        Nombre="Otra",
        Apellido="Persona",
        NombreUsuario=nombre_usuario,
        Email=email,
        HashedPassword=hash_password("Password123!"),
        Activo=True,
        EmailConfirmado=True,
    )
    db_session.add(usuario)
    db_session.commit()
    return usuario


@pytest.mark.parametrize(
    "configuracion, codigo",
    [
        ({"google_auth_enabled": False, "google_client_ids": [CLIENTE]}, 503),
        ({"google_auth_enabled": True, "google_client_ids": []}, 500),
    ],
)
def test_no_consulta_a_google_sin_configuracion(http, servicio, monkeypatch, configuracion, codigo):
    monkeypatch.setattr(modulo, "settings", SimpleNamespace(**configuracion))
    with pytest.raises(HTTPException) as error:
        servicio.verify_id_token(TOKEN)
    assert error.value.status_code == codigo
    assert http.llamadas == []


@pytest.mark.parametrize("emisor", ["accounts.google.com", "https://accounts.google.com"])
def test_acepta_un_id_token_valido(http, servicio, emisor):
    http.respuestas = [(200, {**DATOS_ID, "iss": emisor})]
    assert servicio.verify_id_token(TOKEN) == _identidad()
    assert len(http.llamadas) == 1
    assert http.llamadas[0][1]["params"] == {"id_token": TOKEN}


@pytest.mark.parametrize(
    "cambios",
    [
        {"aud": "otra-app"},
        {"iss": "https://sitio-falso.test"},
        {"email": None},
        {"sub": None},
    ],
)
def test_rechaza_un_id_token_que_no_corresponde(http, servicio, cambios):
    http.respuestas = [(200, {**DATOS_ID, **cambios}), RECHAZO]
    with pytest.raises(HTTPException) as error:
        servicio.verify_id_token(TOKEN)
    assert error.value.status_code == 401


def test_rechaza_un_id_token_con_correo_sin_verificar(http, servicio):
    http.respuestas = [(200, {**DATOS_ID, "email_verified": "false"})]
    with pytest.raises(HTTPException) as error:
        servicio.verify_id_token(TOKEN)
    assert error.value.status_code == 403


@pytest.mark.parametrize("campo", ["aud", "issued_to", "audience"])
def test_acepta_un_access_token_valido(http, servicio, campo):
    http.respuestas = [RECHAZO, (200, {campo: CLIENTE}), (200, DATOS_USUARIO)]
    assert servicio.verify_id_token(TOKEN) == _identidad(picture=None)
    assert http.llamadas[1][1]["params"] == {"access_token": TOKEN}
    assert http.llamadas[2][1]["headers"] == {"Authorization": f"Bearer {TOKEN}"}


def test_access_token_usa_el_identificador_de_respaldo(http, servicio):
    http.respuestas = [
        RECHAZO,
        (200, {"aud": CLIENTE, "user_id": "google-respaldo"}),
        (200, {**DATOS_USUARIO, "sub": None}),
    ]
    assert servicio.verify_id_token(TOKEN).sub == "google-respaldo"


def test_rechaza_un_access_token_de_otra_app_sin_pedir_el_perfil(http, servicio):
    http.respuestas = [RECHAZO, (200, {"aud": "otra-app"})]
    with pytest.raises(HTTPException) as error:
        servicio.verify_id_token(TOKEN)
    assert error.value.status_code == 401
    assert len(http.llamadas) == 2


@pytest.mark.parametrize(
    "perfil, codigo",
    [
        ((500, {"error": "interno"}), 401),
        ((200, {**DATOS_USUARIO, "email": None}), 401),
        ((200, {**DATOS_USUARIO, "email_verified": False}), 403),
    ],
)
def test_rechaza_un_perfil_invalido(http, servicio, perfil, codigo):
    http.respuestas = [RECHAZO, (200, {"aud": CLIENTE}), perfil]
    with pytest.raises(HTTPException) as error:
        servicio.verify_id_token(TOKEN)
    assert error.value.status_code == codigo


def test_informa_si_no_puede_conectarse_con_google(http, servicio):
    http.respuestas = [httpx.ConnectError("sin red"), httpx.ConnectError("sin red")]
    with pytest.raises(HTTPException) as error:
        servicio.verify_id_token(TOKEN)
    assert error.value.status_code == 401


def test_no_registra_el_token_si_google_lo_rechaza(http, servicio, caplog):
    caplog.set_level(logging.INFO, logger=modulo.__name__)
    http.respuestas = [(400, None), (400, None)]
    with pytest.raises(HTTPException):
        servicio.verify_id_token(TOKEN)
    assert TOKEN not in caplog.text


def test_encuentra_la_cuenta_vinculada_y_actualiza_sus_datos(db_session, servicio, usuario_google):
    usuario_google.EmailConfirmado = False
    usuario_google.ProveedorAutenticacion = "local"
    usuario_google.FotoUrl = None
    db_session.commit()

    encontrado = servicio.find_existing_user(
        db_session, _identidad(sub=usuario_google.GoogleSub, email="nuevo@gmail.com")
    )

    assert encontrado.IdUsuario == usuario_google.IdUsuario
    assert encontrado.Email == "nuevo@gmail.com"
    assert encontrado.EmailConfirmado is True
    assert encontrado.ProveedorAutenticacion == "google"
    assert encontrado.FotoUrl == "https://foto.google/ana.jpg"


def test_no_reemplaza_la_foto_elegida_por_el_usuario(db_session, servicio, usuario_google):
    usuario_google.FotoUrl = "https://storage.test/profile-photos/propia.jpg"
    db_session.commit()
    encontrado = servicio.find_existing_user(
        db_session, _identidad(sub=usuario_google.GoogleSub, email=usuario_google.Email)
    )
    assert encontrado.FotoUrl == "https://storage.test/profile-photos/propia.jpg"


def test_busca_por_correo_si_la_cuenta_no_esta_vinculada(db_session, servicio, usuario_activo):
    encontrado = servicio.find_existing_user(db_session, _identidad(email=usuario_activo.Email))
    assert encontrado.IdUsuario == usuario_activo.IdUsuario


def test_no_crea_una_cuenta_al_buscar(db_session, servicio):
    assert servicio.find_existing_user(db_session, _identidad()) is None
    assert db_session.query(Usuario).count() == 0


def test_crea_una_cuenta_confirmada(db_session, servicio):
    usuario = servicio.create_user_from_google(db_session, _identidad())
    assert usuario.IdUsuario is not None
    assert (usuario.Nombre, usuario.Apellido) == ("Ana", "Gómez")
    assert usuario.NombreUsuario == "anagomez"
    assert usuario.Email == "ana.gomez@gmail.com"
    assert usuario.GoogleSub == "google-1"
    assert usuario.ProveedorAutenticacion == "google"
    assert usuario.FotoUrl == "https://foto.google/ana.jpg"
    assert usuario.EmailConfirmado is True
    assert usuario.HashedPassword


def test_no_crea_una_cuenta_con_un_correo_registrado(db_session, servicio, usuario_activo):
    with pytest.raises(HTTPException) as error:
        servicio.create_user_from_google(db_session, _identidad(email=usuario_activo.Email))
    assert error.value.status_code == 409
    assert db_session.query(Usuario).count() == 1


def test_genera_un_nombre_de_usuario_libre_sin_distinguir_mayusculas(db_session, servicio):
    _crear_usuario(db_session, "AnaGomez", "otra1@test.com")
    _crear_usuario(db_session, "anagomez1", "otra2@test.com")
    usuario = servicio.create_user_from_google(db_session, _identidad())
    assert usuario.NombreUsuario == "anagomez2"


@pytest.mark.parametrize(
    "nombre, esperado",
    [
        ("Ana", ("Ana", "Google")),
        ("Ana María López", ("Ana", "María López")),
        ("", ("ana.gomez", "Google")),
    ],
)
def test_resuelve_el_nombre_con_datos_incompletos(servicio, nombre, esperado):
    identidad = _identidad(given_name="", family_name="", name=nombre)
    assert servicio._resolve_names(identidad) == esperado