import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm.attributes import set_committed_value
from sqlalchemy import BigInteger, create_engine, DateTime, event, inspect as sa_inspect
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from datetime import date as date_type, timedelta, timezone
from app.main import app
from app.db.session import Base, get_db
from app.core.security import hash_password, create_access_token
from app.services.mail import get_mail_service
from app.services.auth import limite_intentos_login
from app.models.usuario import Usuario
from app.models.plan import Plan
from app.models.estado_viaje import EstadoViaje
from app.models.tramo_traslado_viaje import TipoTramoTraslado
from app.models.estado_participacion import EstadoParticipacion
from app.models.estado_invitacion import EstadoInvitacion
from app.models.rol_participante import RolParticipante
from app.models.viaje import Viaje
from app.models.categorias_gastos import CategoriasGastos
from app.models.estado_transferencia_liquidacion import EstadoTransferenciaLiquidacion
from app.models.participante_viaje import ParticipanteViaje
from app.models.moneda import Moneda



@compiles(BigInteger, "sqlite")
def _compile_big_integer_as_integer_for_sqlite(type_, compiler, **kw):
    return "INTEGER"


def _hacer_fechas_aware(target):
    for atributo in sa_inspect(target).mapper.column_attrs:
        columna = atributo.columns[0]
        if not (isinstance(columna.type, DateTime) and columna.type.timezone):
            continue
        valor = target.__dict__.get(atributo.key)
        if valor is not None and valor.tzinfo is None:
            set_committed_value(target, atributo.key, valor.replace(tzinfo=timezone.utc))


@event.listens_for(Base, "load", propagate=True)
def _fechas_aware_al_cargar(target, context):
    _hacer_fechas_aware(target)


@event.listens_for(Base, "refresh", propagate=True)
def _fechas_aware_al_refrescar(target, context, attrs):
    _hacer_fechas_aware(target)


engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


@pytest.fixture()
def db_session():
    Base.metadata.create_all(bind=engine)
    session = TestingSessionLocal()
    session.add_all([
    Plan(IdPlan=1, Nombre="gratuito", MaxParticipantesViaje=3, MaxViajesActivos=5,
        MaxSugerenciasDiarias=10, MaxEscaneosMensuales=3, MaxAlmacenamientoMb=100, Activo=True),
    Plan(IdPlan=2, Nombre="pro", MaxParticipantesViaje=3, MaxViajesActivos=15,
        MaxSugerenciasDiarias=20, MaxEscaneosMensuales=50, MaxAlmacenamientoMb=2048, Activo=True),
])
    session.commit()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)


class _FakeMailService:

    def __init__(self):
        self.enviados = []

    def send_template(self, **kwargs):
        self.enviados.append(kwargs)

    def send_html(self, **kwargs):
        self.enviados.append(kwargs)


@pytest.fixture()
def client(db_session):
    """TestClient de FastAPI con la DB real reemplazada por la de test."""

    def _override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    app.dependency_overrides[get_mail_service] = lambda: _FakeMailService()
    limite_intentos_login.reiniciar()
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    limite_intentos_login.reiniciar()


@pytest.fixture()
def master_data(db_session):
    """Datos maestros que la mayoría de los endpoints dan por hecho que existen."""
    estados_viaje = [EstadoViaje(Nombre=n, Activo=True) for n in ("activo", "finalizado", "cancelado", "eliminado")]

    estados_participacion = [
        EstadoParticipacion(Nombre="invitado", Descripcion="Invitacion pendiente de respuesta.", Activo=True),
        EstadoParticipacion(Nombre="aceptado", Descripcion="Participacion aceptada.", Activo=True),
        EstadoParticipacion(Nombre="rechazado", Descripcion="Invitacion rechazada.", Activo=True),
        EstadoParticipacion(Nombre="expulsado", Descripcion="Participante removido del viaje.", Activo=True),
        EstadoParticipacion(Nombre="salio", Descripcion="Participante abandono voluntariamente el viaje.", Activo=True),
        EstadoParticipacion(Nombre="cancelada", Descripcion="Invitacion cancelada por el administrador.", Activo=True),
        EstadoParticipacion(Nombre="vencida", Descripcion="Invitacion vencida porque el viaje finalizo.", Activo=True),
    ]

    estados_invitacion = [
        EstadoInvitacion(Nombre="pendiente", Descripcion="Invitacion externa enviada y aun no aceptada.", Activo=True),
        EstadoInvitacion(Nombre="aceptada", Descripcion="Invitacion aceptada por una cuenta registrada.", Activo=True),
        EstadoInvitacion(Nombre="vencida", Descripcion="Invitacion expirada sin aceptacion.", Activo=True),
        EstadoInvitacion(Nombre="cancelada", Descripcion="Invitacion anulada por el administrador.", Activo=True),
    ]

    roles = [
        RolParticipante(Nombre="administrador", Descripcion="Usuario responsable del viaje.", Activo=True),
        RolParticipante(Nombre="participante", Descripcion="Usuario invitado al viaje.", Activo=True),
    ]

    estados_transferencia = [
        EstadoTransferenciaLiquidacion(Nombre="pendiente", Activo=True),
        EstadoTransferenciaLiquidacion(Nombre="realizada", Activo=True),
        EstadoTransferenciaLiquidacion(Nombre="informada", Activo=True),
        EstadoTransferenciaLiquidacion(Nombre="anulada", Activo=True),
    ]

    tipos_tramos = [
        TipoTramoTraslado(IdTipoTramoTraslado=id_tipo, Nombre=nombre, Activo=True)
        for id_tipo, nombre in ((1, "ida"), (2, "entre_destinos"), (3, "regreso"))
    ]

    # Monedas: crear un viaje valida que la moneda exista (Viajes.Moneda es FK a Monedas).
    monedas = [
        Moneda(Codigo=codigo, Nombre=nombre)
        for codigo, nombre in (("ARS", "Peso argentino"), ("USD", "Dólar estadounidense"), ("EUR", "Euro"))
    ]

    db_session.add_all(estados_viaje + estados_participacion + estados_invitacion + roles + estados_transferencia + tipos_tramos + monedas)
    db_session.commit()


@pytest.fixture()
def usuario_activo(db_session):
    """Un usuario con email confirmado, listo para loguear."""
    usuario = Usuario(
        Nombre="Ana",
        Apellido="Test",
        NombreUsuario="ana_test",
        Email="ana@test.com",
        HashedPassword=hash_password("Password123!"),
        Activo=True,
        EmailConfirmado=True,
    )
    db_session.add(usuario)
    db_session.commit()
    db_session.refresh(usuario)
    return usuario


@pytest.fixture()
def auth_headers(usuario_activo):
    token = create_access_token({"sub": usuario_activo.Email, "user_id": usuario_activo.IdUsuario})
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def usuario_google(db_session):
    usuario = Usuario(
        Nombre="Google",
        Apellido="Test",
        NombreUsuario="google_test",
        Email="google@test.com",
        HashedPassword=hash_password("Password123!"),
        GoogleSub="google-sub-123",
        ProveedorAutenticacion="google",
        FotoUrl="https://foto-google.com/foto.jpg",
        Activo=True,
        EmailConfirmado=True,
    )
    db_session.add(usuario)
    db_session.commit()
    db_session.refresh(usuario)
    return usuario


@pytest.fixture()
def auth_headers_google(usuario_google):
    token = create_access_token(
        {
            "sub": usuario_google.Email,
            "user_id": usuario_google.IdUsuario,
        }
    )
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def usuario_facebook(db_session):
    usuario = Usuario(
        Nombre="Facebook",
        Apellido="Test",
        NombreUsuario="facebook_test",
        Email="facebook@test.com",
        HashedPassword=hash_password("Password123!"),
        FacebookId="facebook-id-123",
        ProveedorAutenticacion="facebook",
        FotoUrl="https://foto-facebook.com/foto.jpg",
        Activo=True,
        EmailConfirmado=True,
    )
    db_session.add(usuario)
    db_session.commit()
    db_session.refresh(usuario)
    return usuario


@pytest.fixture()
def auth_headers_facebook(usuario_facebook):
    token = create_access_token(
        {
            "sub": usuario_facebook.Email,
            "user_id": usuario_facebook.IdUsuario,
        }
    )
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def viaje_con_admin(db_session, master_data, usuario_activo):
    """Viaje donde usuario_activo es admin y ya es participante 'aceptado'."""
    estado_activo = db_session.query(EstadoViaje).filter_by(Nombre="activo").first()
    rol_admin = db_session.query(RolParticipante).filter_by(Nombre="administrador").first()
    estado_aceptado = db_session.query(EstadoParticipacion).filter_by(Nombre="aceptado").first()

    viaje = Viaje(
        Titulo="Viaje de test",
        FechaInicio=date_type.today() + timedelta(days=30),
        FechaFin=date_type.today() + timedelta(days=39),
        IdEstadoViaje=estado_activo.IdEstadoViaje,
        Moneda="ARS",
        IdAdministrador=usuario_activo.IdUsuario,
    )
    db_session.add(viaje)
    db_session.flush()

    participante = ParticipanteViaje(
        IdViaje=viaje.IdViaje,
        IdUsuario=usuario_activo.IdUsuario,
        IdRolParticipante=rol_admin.IdRolParticipante,
        IdEstadoParticipacion=estado_aceptado.IdEstadoParticipacion,
    )
    db_session.add(participante)
    db_session.commit()
    db_session.refresh(viaje)
    db_session.refresh(participante)
    return viaje, participante


@pytest.fixture()
def categoria_gasto(db_session):
    categoria = CategoriasGastos(Nombre="Comida", Activo=True)
    db_session.add(categoria)
    db_session.commit()
    db_session.refresh(categoria)
    return categoria

@pytest.fixture()
def planificacion_master_data(db_session):
    """Intereses y ritmos de viaje del asistente de planificación (US 86).

    Replica los datos sembrados por la migración b86a1c2d3e4f.
    """
    from app.models.interes_planificacion import InteresPlanificacion
    from app.models.ritmo_viaje import RitmoViaje

    intereses = [
        InteresPlanificacion(Nombre=nombre, Icono=icono, Orden=orden, Activo=True)
        for orden, (nombre, icono) in enumerate(
            [
                ("Gastronomía", "utensils"),
                ("Cultura e historia", "landmark"),
                ("Naturaleza y aire libre", "tree"),
                ("Aventura", "person-hiking"),
                ("Vida nocturna", "martini-glass-citrus"),
                ("Compras", "bag-shopping"),
                ("Relax", "spa"),
            ],
            start=1,
        )
    ]
    ritmos = [
        RitmoViaje(Nombre="Tranquilo", Descripcion="Pocas actividades por día.", Orden=1, Activo=True),
        RitmoViaje(Nombre="Moderado", Descripcion="Equilibrio entre actividades y descanso.", Orden=2, Activo=True),
        RitmoViaje(Nombre="Intenso", Descripcion="Varias actividades por día.", Orden=3, Activo=True),
    ]
    db_session.add_all(intereses + ritmos)
    db_session.commit()
    return {
        "intereses": {i.Nombre: i.IdInteresPlanificacion for i in intereses},
        "ritmos": {r.Nombre: r.IdRitmoViaje for r in ritmos},
    }


@pytest.fixture(autouse=True)
def _sesiones_directas_usan_db_de_test(monkeypatch):
    """Algunas partes del código abren `SessionLocal()` por su cuenta (p. ej. la
    verificación de sesión en `decode_access_token`), salteándose el override de
    `get_db`. Sin esto, los tests se conectan a la DATABASE_URL real del `.env`."""
    import app.db.session as session_module

    monkeypatch.setattr(session_module, "SessionLocal", TestingSessionLocal)
