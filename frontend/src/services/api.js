import { Platform } from "react-native";
import Constants from "expo-constants";
import { Directory, File, Paths, UploadType } from "expo-file-system";

const AUTH_TOKEN_KEY = "auth_token";
const BACKEND_PORT = 8000;


export function resolveDevServerHost(constants = Constants) {
  const hostUri =
    constants?.expoConfig?.hostUri ??
    constants?.expoGoConfig?.debuggerHost ??
    constants?.manifest2?.extra?.expoClient?.hostUri ??
    constants?.manifest?.debuggerHost ??
    null;
  if (!hostUri) return null;

  const host = String(hostUri).split("/")[0].split(":")[0];
  if (!host || host.endsWith(".exp.direct") || host.endsWith(".ngrok.io")) return null;
  return host;
}

export function resolveApiBaseUrl({
  envUrl = process.env.EXPO_PUBLIC_API_BASE_URL,
  platformOS = Platform.OS,
  constants = Constants,
} = {}) {
  if (envUrl) {
    return envUrl;
  }
  if (platformOS === "web" && typeof window !== "undefined") {
    return `${window.location.protocol}//${window.location.hostname}:${BACKEND_PORT}/api/v1`;
  }

  const devHost = resolveDevServerHost(constants);
  if (devHost) {
    return `http://${devHost}:${BACKEND_PORT}/api/v1`;
  }


  if (platformOS === "android") {
    return `http://10.0.2.2:${BACKEND_PORT}/api/v1`;
  }

  return `http://127.0.0.1:${BACKEND_PORT}/api/v1`;
}

const API_BASE_URL = resolveApiBaseUrl();

export async function getStoredToken() {
  try {
    if (Platform.OS === "web") {
      return typeof localStorage !== "undefined" ? localStorage.getItem(AUTH_TOKEN_KEY) : null;
    }
    const SecureStore = await import("expo-secure-store");
    return SecureStore.getItemAsync(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

function resolveWsBaseUrl() {
  return API_BASE_URL.replace(/^http/, "ws").replace(/\/api\/v1$/, "");
}

export async function getItinerarySocketUrl(tripId) {
  const token = await getStoredToken();
  const wsBase = resolveWsBaseUrl();
  return `${wsBase}/ws/trips/${tripId}/itinerary?token=${encodeURIComponent(token ?? "")}`;
}

export async function getExpenseEditSocketUrl(expenseId) {
  const token = await getStoredToken();
  const wsBase = resolveWsBaseUrl();
  return `${wsBase}/api/v1/gastos/ws/${expenseId}?token=${encodeURIComponent(token ?? "")}`;
}

export async function getNotificationsSocketUrl() {
  const token = await getStoredToken();
  const wsBase = resolveWsBaseUrl();
  return `${wsBase}/api/v1/notificaciones/ws/notifications?token=${encodeURIComponent(token ?? "")}`;
}

async function authHeaders() {
  const token = await getStoredToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}


const tripFinishedListeners = new Set();

export function onTripFinishedError(listener) {
  tripFinishedListeners.add(listener);
  return () => tripFinishedListeners.delete(listener);
}

const sessionExpiredListeners = new Set();

export function onSessionExpired(listener) {
  sessionExpiredListeners.add(listener);
  return () => sessionExpiredListeners.delete(listener);
}

function readHeader(headers, name) {
  if (!headers) return null;
  if (typeof headers.get === "function") return headers.get(name);
  const key = Object.keys(headers).find((item) => item.toLowerCase() === name.toLowerCase());
  return key ? headers[key] : null;
}

function buildApiError(message, status, headers) {
  const error = new Error(message);
  error.status = status;
  const retryAfter = Number(readHeader(headers, "Retry-After"));
  error.retryAfter = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null;
  error.code = readHeader(headers, "X-Error-Code");
  const isTripFinished =
    error.code === "TRIP_FINISHED" || (status === 409 && /viaje ya finaliz/i.test(message));
  if (status === 401 && message === "No autenticado") {
    error.code = "SESSION_EXPIRED";
    sessionExpiredListeners.forEach((listener) => {
      try {
        listener(error);
      } catch {}
    });
  }
  if (isTripFinished) {
    error.code = "TRIP_FINISHED";
    tripFinishedListeners.forEach((listener) => {
      try {
        listener(error);
      } catch {}
    });
  }
  return error;
}

function messageFromBody(body, fallbackMessage) {
  try {
    const data = typeof body === "string" ? JSON.parse(body) : body;
    if (Array.isArray(data?.detail)) {
      return data.detail.map((item) => item.msg ?? item.message ?? JSON.stringify(item)).join(". ");
    }
    if (data?.detail && typeof data.detail === "object") {
      return data.detail.mensaje || fallbackMessage;
    }
    return data?.detail || data?.message || fallbackMessage;
  } catch {
    return fallbackMessage;
  }
}

function detalleFromBody(body) {
  try {
    const data = typeof body === "string" ? JSON.parse(body) : body;
    const detail = data?.detail;
    return detail && typeof detail === "object" && !Array.isArray(detail) ? detail : null;
  } catch {
    return null;
  }
}

function buildUploadError(body, fallbackMessage, status, headers) {
  const error = buildApiError(messageFromBody(body, fallbackMessage), status, headers);
  const detalle = detalleFromBody(body);
  if (detalle) error.detalle = detalle;
  return error;
}

async function parseResponse(response, fallbackMessage) {
  if (response.ok) {
    return response.json();
  }

  let message = fallbackMessage;
  let detalle = null;
  try {
    const data = await response.json();
    if (Array.isArray(data.detail)) {
      message = data.detail
        .map((item) => item.msg ?? item.message ?? JSON.stringify(item))
        .join(". ");
    } else if (typeof data.detail === "string") {
      message = data.detail;
    } else if (data.detail && typeof data.detail === "object") {
      detalle = data.detail;
      if (typeof data.detail.mensaje === "string") message = data.detail.mensaje;
    }
  } catch {
    message = fallbackMessage;
  }

  const error = buildApiError(message, response.status, response.headers);
  if (detalle) error.detalle = detalle;
  throw error;
}

export async function resendConfirmation(email) {
  const response = await fetch(`${API_BASE_URL}/auth/resend-confirmation`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: email.trim().toLowerCase() }),
  });
  return parseResponse(response, "No se pudo solicitar el enlace. Intentá nuevamente.");
}

export async function loginUser(email, password) {
  const response = await fetch(`${API_BASE_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return parseResponse(response, "No se pudo iniciar sesión");
}

export async function loginWithGoogle(idToken) {
  const response = await fetch(`${API_BASE_URL}/auth/google`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken }),
  });
  return parseResponse(response, "No se pudo iniciar sesión con Google");
}

export async function loginWithFacebook(accessToken) {
  const response = await fetch(`${API_BASE_URL}/auth/facebook`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ accessToken }),
  });
  return parseResponse(response, "No se pudo iniciar sesión con Facebook");
}

export async function registerWithFacebook(accessToken, aceptaTerminos) {
  const response = await fetch(`${API_BASE_URL}/auth/register/facebook`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      accessToken,
      aceptaTerminos,
    }),
  });

  return parseResponse(
    response,
    "No se pudo completar el registro con Facebook"
  );
}

export async function registerWithGoogle(idToken, aceptaTerminos) {
  const response = await fetch(`${API_BASE_URL}/auth/register/google`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      idToken,
      aceptaTerminos,
    }),
  });

  return parseResponse(
    response,
    "No se pudo completar el registro con Google"
  );
}

export async function getTerms() {
  const response = await fetch(`${API_BASE_URL}/legal/terms`);
  return parseResponse(response, "No se pudieron cargar los terminos y condiciones");
}

export async function getTrips() {
  const response = await fetch(`${API_BASE_URL}/trips`, {
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudieron obtener los viajes");
}

export async function getTripDetail(tripId) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}`, {
    headers: await authHeaders(),
    cache: "no-store",
  });
  return parseResponse(response, "No se pudo obtener el detalle del viaje");
}

export async function generateTripRoute(tripId, dayId, modo = "walking", idDestino = null) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/days/${dayId}/route`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify(idDestino ? { modo, idDestino } : { modo }),
  });
  return parseResponse(response, "No se pudo generar la ruta");
}

export async function getTripPlaces(tripId) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/places`, {
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudieron obtener los lugares de interés");
}

export async function searchTripPlaces(tripId, query, sessionToken) {
  const params = new URLSearchParams({
    q: query,
  });

  if (sessionToken) {
    params.append("sessionToken", sessionToken);
  }

  const response = await fetch(
    `${API_BASE_URL}/trips/${tripId}/places/search?${params.toString()}`,
    {
      headers: await authHeaders(),
    }
  );

  return parseResponse(response, "No se pudieron buscar lugares");
}

export async function resolveTripPlace(tripId, placeId, sessionToken) {
  const params = new URLSearchParams({
    placeId,
  });

  if (sessionToken) {
    params.append("sessionToken", sessionToken);
  }

  const response = await fetch(
    `${API_BASE_URL}/trips/${tripId}/places/resolve?${params.toString()}`,
    {
      headers: await authHeaders(),
    }
  );

  return parseResponse(response, "No se pudo resolver el lugar seleccionado");
}

export async function getTripPopularPlaces(tripId, lat, lng, limit = 6) {
  const response = await fetch(
    `${API_BASE_URL}/trips/${tripId}/places/popular?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}&limit=${encodeURIComponent(limit)}`,
    {
      headers: await authHeaders(),
    }
  );
  return parseResponse(response, "No se pudieron obtener los lugares populares");
}

export async function getNearbyPlaces(tripId, lat, lng, category, radius = 2000, limit = 20) {
  const params = new URLSearchParams();
  params.set("lat", String(lat));
  params.set("lng", String(lng));
  if (category) {
    params.set("category", category);
  }
  params.set("radius", String(radius));
  params.set("limit", String(limit));

  const response = await fetch(
    `${API_BASE_URL}/trips/${tripId}/places/nearby?${params.toString()}`,
    {
      headers: await authHeaders(),
    }
  );
  return parseResponse(response, "No se pudieron obtener los puntos de interés cercanos");
}

export async function getTripPlaceDetail(tripId, tripPlaceId) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/places/${tripPlaceId}`, {
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudo obtener el detalle del lugar");
}

export async function getPlaceDetails(tripId, placeId) {
  const response = await fetch(
    `${API_BASE_URL}/trips/${tripId}/places/details?placeId=${encodeURIComponent(placeId)}`,
    {
      headers: await authHeaders(),
    }
  );
  return parseResponse(response, "No se pudieron obtener las reseñas del lugar");
}

export async function saveTripPlace(tripId, payload) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/places`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify(payload),
  });
  return parseResponse(response, "No se pudo guardar el lugar en el viaje");
}

export async function saveActivityLocation(tripId, payload) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/places/location`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify(payload),
  });

  return parseResponse(
    response,
    "No se pudo guardar la ubicación de la actividad"
  );
}


export async function scheduleTripPlace(tripId, tripPlaceId, payload, options = {}) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/places/${tripPlaceId}/schedule${activityWarningQuery(options)}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify(payload),
  });
  return parseResponse(response, "No se pudo agregar el lugar al itinerario");
}

export async function updateTrip(tripId, payload) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}`, {
    method: "PUT",
    headers: {
      ...(await authHeaders()),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  return parseResponse(response, "No se pudieron guardar los cambios del viaje");
}

export async function addTripParticipant(tripId, payload) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/participants`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify(payload),
  });
  return parseResponse(response, "No se pudo agregar el participante");
}

export async function removeTripParticipant(tripId, userId) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/participants/${userId}`, {
    method: "DELETE",
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudo quitar el participante");
}

export async function removeTripExternalInvitation(tripId, email) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/external-invitations`, {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify({ email }),
  });
  return parseResponse(response, "No se pudo quitar la invitación externa");
}


export async function getSentInvitations(tripId, estado) {
  const query = estado ? `?estado=${encodeURIComponent(estado)}` : "";
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/invitations/sent${query}`, {
    headers: await authHeaders(),
    cache: "no-store",
  });
  return parseResponse(response, "No se pudieron obtener las invitaciones enviadas");
}

export async function cancelSentInvitation(tripId, userId) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/invitations/${userId}/cancel`, {
    method: "POST",
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudo cancelar la invitación");
}

export async function getUsers(search = "", limit = 8) {
  const params = new URLSearchParams();
  if (search.trim()) params.set("q", search.trim());
  params.set("limit", String(limit));

  const response = await fetch(`${API_BASE_URL}/users?${params.toString()}`, {
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudieron obtener los usuarios");
}

export async function getCurrentUser() {
  const response = await fetch(`${API_BASE_URL}/users/me`, {
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudo obtener el usuario actual");
}

export async function getMyLimits() {
  const response = await fetch(`${API_BASE_URL}/users/me/limites`, {
    headers: await authHeaders(),
    cache: "no-store",
  });
  return parseResponse(response, "No se pudieron obtener los límites de tu plan");
}

export async function getAvailablePlans() {
  const response = await fetch(`${API_BASE_URL}/users/me/planes`, {
    headers: await authHeaders(), cache: "no-store",
  });
  return parseResponse(response, "No se pudieron obtener los planes vigentes.");
}

export async function getSubscriptionSummary() {
  const response = await fetch(`${API_BASE_URL}/users/me/suscripcion/resumen`, {
    headers: await authHeaders(), cache: "no-store",
  });
  return parseResponse(response, "No se pudo obtener el resumen de la suscripción.");
}

export async function startSubscription({ modalidad, aceptaRenovacionAutomatica }) {
  const response = await fetch(`${API_BASE_URL}/users/me/suscripcion`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authHeaders()) },
    body: JSON.stringify({ modalidad, aceptaRenovacionAutomatica }),
  });
  return parseResponse(response, "No se pudo iniciar la suscripción.");
}

export async function getSubscriptionStatus() {
  const response = await fetch(`${API_BASE_URL}/users/me/suscripcion/estado`, {
    headers: await authHeaders(), cache: "no-store",
  });
  return parseResponse(response, "No se pudo consultar el estado de tu suscripción.");
}

export async function getSubscriptionManagement() {
  const response = await fetch(`${API_BASE_URL}/users/me/suscripcion`, {
    headers: await authHeaders(), cache: "no-store",
  });
  return parseResponse(response, "No se pudo obtener tu suscripción.");
}

export async function getSubscriptionPayments() {
  const response = await fetch(`${API_BASE_URL}/users/me/suscripcion/pagos`, {
    headers: await authHeaders(), cache: "no-store",
  });
  return parseResponse(response, "No se pudo obtener tu historial de pagos.");
}

export async function cancelSubscription() {
  const response = await fetch(`${API_BASE_URL}/users/me/suscripcion/cancelar`, {
    method: "POST",
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudo cancelar la renovación de tu suscripción.");
}

export async function reactivateSubscription() {
  const response = await fetch(`${API_BASE_URL}/users/me/suscripcion/reactivar`, {
    method: "POST",
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudo reactivar la renovación de tu suscripción.");
}

export async function getAccountUsage(pagina = 1) {
  const response = await fetch(`${API_BASE_URL}/users/me/consumo?pagina=${pagina}`, {
    headers: await authHeaders(), cache: "no-store",
  });
  return parseResponse(response, "No se pudo obtener el consumo de tu cuenta.");
}

export async function changePassword({ passwordActual, passwordNueva, confirmacion }) {
  const response = await fetch(`${API_BASE_URL}/users/me/password`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify({ passwordActual, passwordNueva, confirmacion }),
  });
  return parseResponse(response, "No se pudo cambiar la contraseña");
}

export async function getPrivacySettings() {
  const response = await fetch(`${API_BASE_URL}/users/me/privacidad`, {
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudieron obtener tus preferencias de privacidad");
}

export async function updatePrivacySettings(settings) {
  const response = await fetch(`${API_BASE_URL}/users/me/privacidad`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify(settings),
  });
  return parseResponse(response, "No se pudieron guardar tus preferencias de privacidad");
}

export async function verifyPassword(password) {
  const response = await fetch(
    `${API_BASE_URL}/users/me/verify-password`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(await authHeaders()),
      },
      body: JSON.stringify({ password }),
    }
  );

  return parseResponse(
    response,
    "No se pudo verificar la contraseña"
  );
}

export async function deleteCurrentUser(password = null) {
  const headers = await authHeaders();

  const options = {
    method: "DELETE",
    headers: {
      ...headers,
    },
  };

  if (password) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify({ password });
  }

  const response = await fetch(`${API_BASE_URL}/users/me`, options);

  if (response.status === 204) {
    return true;
  }

  return parseResponse(
    response,
    "No se pudo eliminar la cuenta"
  );
}

export async function getPaisesVisitados() {
  const response = await fetch(`${API_BASE_URL}/users/me/paises-visitados`, {
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudieron obtener los países visitados");
}

export async function getAchievements() {
  const response = await fetch(`${API_BASE_URL}/users/me/logros`, {
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudieron obtener los logros");
}

export async function updateCurrentUser(payload) {
  const response = await fetch(`${API_BASE_URL}/users/me`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify(payload),
  });
  return parseResponse(response, "No se pudo actualizar el perfil");
}

export async function registerPushToken(payload) {
  const response = await fetch(`${API_BASE_URL}/users/me/push-tokens`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify(payload),
  });

  return parseResponse(response, "No se pudo registrar el dispositivo para notificaciones push");
}

export async function revokePushToken(payload) {
  const response = await fetch(`${API_BASE_URL}/users/me/push-tokens/revoke`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify(payload),
  });

  return parseResponse(response, "No se pudo desactivar el dispositivo para notificaciones push");
}

export async function uploadProfilePhoto(archivo) {
  const token = await getStoredToken();
  const fileType = archivo.mimeType || archivo.type || "application/octet-stream";

  if (Platform.OS === "web") {
    const formData = new FormData();
    const safeName = archivo.fileName || archivo.name || "perfil.jpg";

    if (archivo.file instanceof Blob || archivo.file instanceof File) {
      formData.append("archivo", archivo.file, safeName);
    } else if (archivo.uri && archivo.uri.startsWith("blob:")) {
      const response = await fetch(archivo.uri);
      const blob = await response.blob();
      formData.append("archivo", blob, safeName);
    } else {
      formData.append("archivo", archivo, safeName);
    }

    const response = await fetch(`${API_BASE_URL}/users/me/photo`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });

    return parseResponse(response, "No se pudo subir la foto de perfil");
  }

  const file = new File(archivo.uri);
  const result = await file.upload(`${API_BASE_URL}/users/me/photo`, {
    httpMethod: "POST",
    uploadType: UploadType.MULTIPART,
    fieldName: "archivo",
    mimeType: fileType,
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (result.status < 200 || result.status >= 300) {
    let mensaje = "No se pudo subir la foto de perfil";
    try {
      const parsed = JSON.parse(result.body);
      mensaje = parsed.detail || parsed.message || mensaje;
    } catch {}
    throw new Error(mensaje);
  }

  try {
    return JSON.parse(result.body);
  } catch {
    return result.body;
  }
}

export async function createTrip(payload) {
  const response = await fetch(`${API_BASE_URL}/trips`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify(payload),
  });
  return parseResponse(response, "No se pudo crear el viaje");
}

export async function getPendingInvitations() {
  const response = await fetch(`${API_BASE_URL}/trips/invitations/pending`, {
    headers: await authHeaders(), 
  });
  return parseResponse(response, "No se pudieron obtener las invitaciones pendientes");
}

export async function respondToInvitation(tripId, decision) {
  const response = await fetch(`${API_BASE_URL}/trips/invitations/${tripId}/respond`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()), 
    },
    body: JSON.stringify({ decision }),
  });
  return parseResponse(response, "No se pudo procesar la respuesta a la invitación");
}

export async function getExpenseCategories() {
  const response = await fetch(`${API_BASE_URL}/gastos/categories`, {
    headers: await authHeaders(),
  });

  return parseResponse(
    response,
    "No se pudieron obtener las categorías"
  );
}


export async function getTripExpenses(tripId, categoria) {
  const query = categoria ? `?categoria=${encodeURIComponent(categoria)}` : "";
  const response = await fetch(`${API_BASE_URL}/gastos/trips/${tripId}${query}`, {
    headers: await authHeaders(),
    cache: "no-store",
  });
  return parseResponse(response, "No se pudieron obtener los gastos del viaje");
}

export async function getTripParticipants(tripId) {
  const response = await fetch(
    `${API_BASE_URL}/gastos/trips/${tripId}/participants`,
    {
      headers: await authHeaders(),
    }
  );

  return parseResponse(
    response,
    "No se pudieron obtener los participantes"
  );
}

export async function createExpense(payload) {
  const response = await fetch(`${API_BASE_URL}/gastos`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify(payload),
  });

  return parseResponse(
    response,
    "No se pudo crear el gasto"
  );
}


export async function getPossibleDuplicateExpenses(
  tripId,
  { FechaGasto, MontoOriginal, MonedaOriginal, EsCompartido, IdPagador }
) {
  const params = new URLSearchParams({
    fecha_gasto: FechaGasto,
    monto_original: String(MontoOriginal),
    moneda_original: MonedaOriginal,
    es_compartido: EsCompartido ? "true" : "false",
  });
  if (EsCompartido && IdPagador != null) {
    params.append("id_pagador", String(IdPagador));
  }
  const response = await fetch(
    `${API_BASE_URL}/gastos/trips/${tripId}/posibles-duplicados?${params.toString()}`,
    { headers: await authHeaders() }
  );
  return parseResponse(response, "No se pudieron verificar posibles gastos duplicados");
}

export async function deleteExpense(expenseId, { eliminarComprobante = false } = {}) {
  const query = eliminarComprobante ? "?eliminar_comprobante=true" : "";
  const response = await fetch(`${API_BASE_URL}/gastos/${expenseId}${query}`, {
    method: "DELETE",
    headers: await authHeaders(),
  });

  return parseResponse(
    response,
    "No se pudo eliminar el gasto"
  );
}

export async function getExpenseDetail(expenseId) {
  const response = await fetch(`${API_BASE_URL}/gastos/${expenseId}`, {
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudo cargar el gasto");
}

export async function updateExpense(expenseId, payload) {
  const response = await fetch(`${API_BASE_URL}/gastos/${expenseId}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify(payload),
  });
  return parseResponse(response, "No se pudo guardar el gasto");
}

export async function updateAiConsent(consiente) {
  const response = await fetch(`${API_BASE_URL}/users/me/consentimiento-ia`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify({ consiente }),
  });
  return parseResponse(response, "No se pudo guardar tu consentimiento");
}


export async function getReceiptScanConfig() {
  const response = await fetch(`${API_BASE_URL}/gastos/escaneo/configuracion`, {
    headers: await authHeaders(),
    cache: "no-store",
  });
  return parseResponse(response, "No se pudo consultar la configuración del escaneo");
}

export async function scanReceipt(tripId, imagen) {
  const url = `${API_BASE_URL}/gastos/trips/${tripId}/escanear-comprobante`;
  const mensajeError = "No se pudo escanear el comprobante";
  const nombre = imagen.fileName || "comprobante.jpg";
  const tipo = imagen.mimeType || "image/jpeg";

  if (Platform.OS === "web") {
    const formData = new FormData();
    if (imagen.file instanceof Blob) {
      formData.append("archivo", imagen.file, nombre);
    } else {
      const blob = await (await fetch(imagen.uri)).blob();
      formData.append("archivo", blob, nombre);
    }
    const response = await fetch(url, {
      method: "POST",
      headers: await authHeaders(),
      body: formData,
    });
    return parseResponse(response, mensajeError);
  }

  const token = await getStoredToken();
  const result = await new File(imagen.uri).upload(url, {
    httpMethod: "POST",
    uploadType: UploadType.MULTIPART,
    fieldName: "archivo",
    mimeType: tipo,
    headers: { Authorization: `Bearer ${token}` },
  });

  if (result.status < 200 || result.status >= 300) {
    throw buildUploadError(result.body, mensajeError, result.status, result.headers);
  }
  return JSON.parse(result.body);
}

export async function attachReceiptToExpense(gastoId, imagen) {
  const url = `${API_BASE_URL}/gastos/${gastoId}/comprobante`;
  const mensajeError = "No se pudo guardar el comprobante en el repositorio";
  const nombre = imagen.fileName || "comprobante.jpg";
  const tipo = imagen.mimeType || "image/jpeg";

  if (Platform.OS === "web") {
    const formData = new FormData();
    if (imagen.file instanceof Blob) {
      formData.append("archivo", imagen.file, nombre);
    } else {
      const blob = await (await fetch(imagen.uri)).blob();
      formData.append("archivo", blob, nombre);
    }
    const response = await fetch(url, {
      method: "POST",
      headers: await authHeaders(),
      body: formData,
    });
    return parseResponse(response, mensajeError);
  }

  const token = await getStoredToken();
  const result = await new File(imagen.uri).upload(url, {
    httpMethod: "POST",
    uploadType: UploadType.MULTIPART,
    fieldName: "archivo",
    mimeType: tipo,
    headers: { Authorization: `Bearer ${token}` },
  });

  if (result.status < 200 || result.status >= 300) {
    throw buildUploadError(result.body, mensajeError, result.status, result.headers);
  }
  return JSON.parse(result.body);
}

export async function getTripSettlement(tripId) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/settlement`, {
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudo obtener la liquidación del viaje");
}

export async function getMySettlementBalance(tripId) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/settlement/mi-saldo`, {
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudo cargar el detalle de tu saldo");
}

export async function rebuildTripSettlement(tripId) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/settlement/rebuild`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
  });
  return parseResponse(response, "No se pudo recalcular la liquidación");
}

export async function reportSettlementTransfer(tripId, transferId) {
  const response = await fetch(
    `${API_BASE_URL}/trips/${tripId}/settlement/transfers/${transferId}/informar`,
    { method: "POST", headers: await authHeaders() }
  );
  return parseResponse(response, "No se pudo avisar la transferencia");
}

export async function rejectSettlementTransfer(tripId, transferId) {
  const response = await fetch(
    `${API_BASE_URL}/trips/${tripId}/settlement/transfers/${transferId}/rechazar`,
    { method: "POST", headers: await authHeaders() }
  );
  return parseResponse(response, "No se pudo rechazar la transferencia");
}

export async function markSettlementTransferPaid(tripId, transferId, realizada = true) {
  const response = await fetch(
    `${API_BASE_URL}/trips/${tripId}/settlement/transfers/${transferId}`,
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        ...(await authHeaders()),
      },
      body: JSON.stringify({ Realizada: realizada }),
    }
  );
  return parseResponse(response, "No se pudo actualizar la transferencia");
}

export async function getCurrencies() {
  const response = await fetch(`${API_BASE_URL}/monedas`, {
    headers: await authHeaders(),
  });

  return parseResponse(
    response,
    "No se pudieron obtener las monedas"
  );
}

export async function getExchangeRate({ origen, destino = "ARS", monto, fecha }) {
  const params = new URLSearchParams({ origen, destino, monto: String(monto) });
  if (fecha) params.append("fecha", fecha);
  const response = await fetch(`${API_BASE_URL}/monedas/cotizacion?${params.toString()}`, {
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudo obtener la cotización");
}

export async function searchCurrencies(search = "") {
  const params = new URLSearchParams();

  if (search.trim()) {
    params.set("q", search.trim());
  }

  const response = await fetch(
    `${API_BASE_URL}/monedas/search?${params.toString()}`,
    {
      headers: await authHeaders(),
    }
  );

  return parseResponse(response, "No se pudieron obtener las monedas");
}

export async function searchDestinations(query, sessionToken) {
  const sessionParam = sessionToken ? `&sessionToken=${encodeURIComponent(sessionToken)}` : "";
  const response = await fetch(
    `${API_BASE_URL}/trips/search?q=${encodeURIComponent(query)}${sessionParam}`,
    {
      headers: await authHeaders(),
    }
  );
  return parseResponse(response, "No se pudieron buscar destinos");
}

export async function resolveDestination(placeId, sessionToken) {
  const sessionParam = sessionToken ? `&sessionToken=${encodeURIComponent(sessionToken)}` : "";
  const response = await fetch(
    `${API_BASE_URL}/trips/destinations/resolve?placeId=${encodeURIComponent(placeId)}${sessionParam}`,
    {
      headers: await authHeaders(),
    }
  );
  return parseResponse(response, "No se pudo resolver el destino seleccionado");
}

export async function createVotacion(payload) {
  const response = await fetch(`${API_BASE_URL}/votaciones`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify(payload),
  });
  return parseResponse(response, "No se pudo crear la votación");
}

export async function getVotaciones(idViaje) {
  const response = await fetch(`${API_BASE_URL}/votaciones?idViaje=${idViaje}`, {
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudieron obtener las votaciones");
}

export async function getResultadosVotacion(idVotacion) {
  const response = await fetch(`${API_BASE_URL}/votaciones/${idVotacion}/resultados`, {
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudieron obtener los resultados");
}

export async function getProgresoVotacion(idVotacion) {
  const response = await fetch(`${API_BASE_URL}/votaciones/${idVotacion}/progreso`, {
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudo obtener el progreso de la votación");
}

export async function emitirVoto(idVotacion, idPropuestas) {
  const response = await fetch(`${API_BASE_URL}/votaciones/${idVotacion}/votar`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify({ idPropuestas }),
  });
  return parseResponse(response, "No se pudo registrar el voto");
}

export async function modificarVoto(idVotacion, idPropuestas) {
  const response = await fetch(`${API_BASE_URL}/votaciones/${idVotacion}/voto`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify({ idPropuestas }),
  });
  return parseResponse(response, "No se pudo registrar el voto");
}

export async function cancelarVotacion(idVotacion) {
  const response = await fetch(`${API_BASE_URL}/votaciones/${idVotacion}/cancelar`, {
    method: "POST",
    headers: {
      ...(await authHeaders()),
    },
    body: JSON.stringify({}),
  });
  return parseResponse(response, "No se pudo cancelar la votación");
}

export async function resolverEmpateVotacion(idVotacion, idPropuesta) {
  const response = await fetch(`${API_BASE_URL}/votaciones/${idVotacion}/desempate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify({ idPropuesta }),
  });
  return parseResponse(response, "No se pudo elegir la propuesta ganadora");
}

function activityWarningQuery(options = {}) {
  return options.ignorarAdvertencia ? "?ignorar_advertencia=true" : "";
}

export async function createActivity(tripId, dayId, payload, options = {}) {
  const response = await fetch(
    `${API_BASE_URL}/trips/${tripId}/days/${dayId}/activities${activityWarningQuery(options)}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(await authHeaders()),
      },
      body: JSON.stringify(payload),
    }
  );
  return parseResponse(response, "No se pudo crear la actividad");
}

export async function updateActivity(tripId, dayId, activityId, payload, options = {}) {
  const response = await fetch(
    `${API_BASE_URL}/trips/${tripId}/days/${dayId}/activities/${activityId}${activityWarningQuery(options)}`,
    {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...(await authHeaders()),
      },
      body: JSON.stringify(payload),
    }
  );

  return parseResponse(response, "No se pudo actualizar la actividad");
}

export async function moveActivity(
  tripId,
  dayId,
  activityId,
  { idDiaDestino, confirmarSuperposicion = false, advertenciaHorario = null } = {}
) {
  const response = await fetch(
    `${API_BASE_URL}/trips/${tripId}/days/${dayId}/activities/${activityId}/mover`,
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        ...(await authHeaders()),
      },
      body: JSON.stringify({
        idDiaDestino,
        confirmarSuperposicion,
        ...(advertenciaHorario ? { advertenciaHorario } : {}),
      }),
    }
  );
  return parseResponse(response, "No se pudo mover la actividad");
}


export async function deleteActivity(tripId, dayId, activityId, { confirmarEliminarTareas = false } = {}) {
  const query = confirmarEliminarTareas ? "?confirmar_eliminar_tareas=true" : "";
  const response = await fetch(
    `${API_BASE_URL}/trips/${tripId}/days/${dayId}/activities/${activityId}${query}`,
    {
      method: "DELETE",
      headers: await authHeaders(),
    }
  );
  return parseResponse(response, "No se pudo eliminar la actividad");
}

export async function createTransfer(tripId, payload) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/traslados`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify(payload),
  });
  return parseResponse(response, "No se pudo agendar el traslado");
}

export async function updateTransfer(tripId, activityId, payload) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/traslados/${activityId}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify(payload),
  });
  return parseResponse(response, "No se pudo actualizar el traslado");
}

export async function hideTransfer(tripId, tramo, oculto = true) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/traslados/ocultar`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify({ tramo, oculto }),
  });
  return parseResponse(response, "No se pudo actualizar el traslado");
}

export async function deleteTrip(tripId) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}`, {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
  });

  if (response.ok) {
    return true; 
  }

  const errorData = await response.json().catch(() => ({}));
  throw new Error(errorData.detail || "No se pudo dar de baja el viaje.");
}

export async function getDocumentCategories() {
  const response = await fetch(
    `${API_BASE_URL}/trips/documents/categories`,
    {
      headers: await authHeaders(),
    }
  );

  return parseResponse(
    response,
    "No se pudieron obtener las categorías de documentos"
  );
}

export async function uploadTripDocument(
  tripId,
  archivo,
  idCategoriaDocumento,
  nombreArchivo,
  esPublico,
  idChecklist = null
) {
  const token = await getStoredToken();
  const fileType = archivo.mimeType || archivo.type || "application/octet-stream";

  if (Platform.OS === "web") {
    const formData = new FormData();
    const safeName = nombreArchivo || archivo.name || "documento.pdf";

    if (archivo.file instanceof Blob || archivo.file instanceof File) {
      formData.append("archivo", archivo.file, safeName);
    } else if (archivo.uri && archivo.uri.startsWith("blob:")) {
      const response = await fetch(archivo.uri);
      const blob = await response.blob();
      formData.append("archivo", blob, safeName);
    } else {
      formData.append("archivo", archivo, safeName);
    }
    formData.append("IdCategoriaDocumento", String(idCategoriaDocumento));
    if (nombreArchivo) formData.append("NombreArchivo", nombreArchivo);

    if (esPublico !== undefined && esPublico !== null) {
      formData.append("EsPublico", String(esPublico));
    }
    if (idChecklist != null) formData.append("IdChecklist", String(idChecklist));

    const response = await fetch(`${API_BASE_URL}/trips/${tripId}/documents`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });

    return parseResponse(response, "No se pudo subir el documento");
  } else {
    const file = new File(archivo.uri);

    const parameters = {
      IdCategoriaDocumento: String(idCategoriaDocumento),
      ...(esPublico !== undefined && esPublico !== null && { EsPublico: String(esPublico) }),
    };
    if (nombreArchivo) {
      parameters.NombreArchivo = nombreArchivo;
    }
    if (idChecklist != null) {
      parameters.IdChecklist = String(idChecklist);
    }

    const result = await file.upload(
      `${API_BASE_URL}/trips/${tripId}/documents`,
      {
        httpMethod: "POST",
        uploadType: UploadType.MULTIPART,
        fieldName: "archivo",
        mimeType: fileType,
        parameters,
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    if (result.status < 200 || result.status >= 300) {
      throw buildUploadError(result.body, "No se pudo subir el documento", result.status, result.headers);
    }

    try {
      return JSON.parse(result.body);
    } catch (e) {
      return result.body;
    }
  }
}

export async function getTripDocuments(tripId) {
  const token = await getStoredToken();

  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/documents`, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
  });

  return parseResponse(response, "No se pudieron cargar los documentos del viaje");
}

export async function getTripStorage(tripId) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/documents/almacenamiento`, {
    headers: await authHeaders(),
    cache: "no-store",
  });
  return parseResponse(response, "No se pudo obtener el espacio de almacenamiento del viaje");
}

export async function downloadTripDocument(tripId, documentId, nombreArchivo) {
  const token = await getStoredToken();
  const downloadUrl = `${API_BASE_URL}/trips/${tripId}/documents/${documentId}/download`;

  if (Platform.OS === "web") {
    const response = await fetch(downloadUrl, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok) {
      return parseResponse(response, "No se pudo descargar el documento");
    }

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);

    const link = window.document.createElement("a");
    link.href = objectUrl;
    link.download = nombreArchivo || `documento-${documentId}`;
    window.document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);

    return { uri: objectUrl, nombre: nombreArchivo };
  }

  const carpetaDestino = new Directory(Paths.document, "documentos-viaje");
  if (!carpetaDestino.exists) {
    carpetaDestino.create();
  }

  const archivoDestino = new File(
    carpetaDestino,
    nombreArchivo || `documento-${documentId}`
  );

  try {
    return await File.downloadFileAsync(downloadUrl, archivoDestino, {
      headers: { Authorization: `Bearer ${token}` },
      idempotent: true,
    });
  } catch (error) {
    throw new Error(
      error?.message || "No se pudo descargar el documento a tu dispositivo"
    );
  }
}

export async function deleteTripDocument(tripId, documentId) {
  const response = await fetch(
    `${API_BASE_URL}/trips/${tripId}/documents/${documentId}`,
    {
      method: "DELETE",
      headers: await authHeaders(),
    }
  );
  return parseResponse(response, "No se pudo eliminar el documento");
}

export async function getRepositorioItems(tripId) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/repositorio`, {
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudo cargar la información del repositorio");
}

export async function createRepositorioItem(tripId, payload) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/repositorio`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify(payload),
  });
  return parseResponse(response, "No se pudo guardar la información");
}

export async function updateRepositorioItem(tripId, itemId, payload) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/repositorio/${itemId}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify(payload),
  });
  return parseResponse(response, "No se pudo actualizar la información");
}

export async function deleteRepositorioItem(tripId, itemId) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/repositorio/${itemId}`, {
    method: "DELETE",
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudo eliminar la información");
}


export async function crearTareaEntradas(tripId, activityId, { tipo, enlace = null, nombreLugar = null }) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/activities/${activityId}/tarea-entradas`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify({ tipo, enlace, nombreLugar }),
  });
  return parseResponse(response, "No se pudo agregar la tarea al checklist");
}

export async function getChecklistCategories() {
  const response = await fetch(`${API_BASE_URL}/trips/checklists/categorias`, {
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudieron obtener las categorías del checklist");
}

export async function getChecklists(tripId) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/checklists`, {
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudieron cargar los checklists del viaje");
}

export async function createChecklist(tripId, payload) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/checklists`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify(payload),
  });
  return parseResponse(response, "No se pudo crear el checklist");
}

export async function updateChecklist(tripId, checklistId, payload) {
  const response = await fetch(
    `${API_BASE_URL}/trips/${tripId}/checklists/${checklistId}`,
    {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...(await authHeaders()),
      },
      body: JSON.stringify(payload),
    }
  );
  return parseResponse(response, "No se pudo actualizar el checklist");
}

export async function toggleChecklistCompletada(tripId, checklistId, completada) {
  const response = await fetch(
    `${API_BASE_URL}/trips/${tripId}/checklists/${checklistId}/completada`,
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        ...(await authHeaders()),
      },
      body: JSON.stringify({ Completada: completada }),
    }
  );
  return parseResponse(response, "No se pudo actualizar el estado de la tarea");
}

export async function getSugerenciaDocumentoTarea(tripId, checklistId) {
  const response = await fetch(
    `${API_BASE_URL}/trips/${tripId}/checklists/${checklistId}/sugerencia-documento`,
    {
      method: "POST",
      headers: await authHeaders(),
    }
  );
  return parseResponse(response, "No se pudo consultar la sugerencia de documento");
}

export async function deleteChecklist(tripId, checklistId) {
  const response = await fetch(
    `${API_BASE_URL}/trips/${tripId}/checklists/${checklistId}`,
    {
      method: "DELETE",
      headers: await authHeaders(),
    }
  );
  return parseResponse(response, "No se pudo eliminar el checklist");
}

export async function updateTripDocument(
  tripId,
  documentId,
  archivo,
  idCategoriaDocumento,
  nombreArchivo,
  esPublico
) {
  const token = await getStoredToken();
  const fileType = archivo ? (archivo.mimeType || archivo.type || "application/octet-stream") : null;

  if (Platform.OS === "web") {
    const formData = new FormData();

    if (archivo) {
      const safeName = nombreArchivo || archivo.name || "documento.pdf";
      if (archivo.file instanceof Blob || archivo.file instanceof File) {
        formData.append("archivo", archivo.file, safeName);
      } else if (archivo.uri && archivo.uri.startsWith("blob:")) {
        const response = await fetch(archivo.uri);
        const blob = await response.blob();
        formData.append("archivo", blob, safeName);
      } else {
        formData.append("archivo", archivo, safeName);
      }
    }

    if (idCategoriaDocumento !== null && idCategoriaDocumento !== undefined) {
      formData.append("IdCategoriaDocumento", String(idCategoriaDocumento));
    }
    if (esPublico !== null && esPublico !== undefined) {
      formData.append("EsPublico", String(esPublico));
    }
    if (nombreArchivo) {
      formData.append("NombreArchivo", nombreArchivo);
    }

    const response = await fetch(`${API_BASE_URL}/trips/${tripId}/documents/${documentId}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });

    return parseResponse(response, "No se pudo actualizar el documento");
  } else {
    const formData = new FormData();

    if (archivo && archivo.uri) {
      const file = new File(archivo.uri);
      const safeName = nombreArchivo || archivo.name || "documento.pdf";
      
      const result = await file.upload(
        `${API_BASE_URL}/trips/${tripId}/documents/${documentId}`,
        {
          httpMethod: "PUT",
          uploadType: UploadType.MULTIPART,
          fieldName: "archivo",
          mimeType: fileType,
          parameters: {
            ...(idCategoriaDocumento !== null && idCategoriaDocumento !== undefined && { IdCategoriaDocumento: String(idCategoriaDocumento) }),
            ...(nombreArchivo && { NombreArchivo: nombreArchivo }),
            ...(esPublico !== undefined && esPublico !== null && { EsPublico: String(esPublico) }),
          },
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (result.status < 200 || result.status >= 300) {
        throw buildUploadError(result.body, "No se pudo actualizar el documento", result.status, result.headers);
      }

      try {
        return JSON.parse(result.body);
      } catch (e) {
        return result.body;
      }
    } else {
      const payload = {};
      if (idCategoriaDocumento !== null && idCategoriaDocumento !== undefined) {
        payload.IdCategoriaDocumento = Number(idCategoriaDocumento);
      }
      if (nombreArchivo) {
        payload.NombreArchivo = nombreArchivo;
      }
      if (esPublico !== undefined && esPublico !== null) {
        payload.EsPublico = esPublico;
      }

      const response = await fetch(`${API_BASE_URL}/trips/${tripId}/documents/${documentId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      return parseResponse(response, "No se pudo actualizar el documento");
    }
  }
}

export async function leaveTrip(tripId, payload) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/leave`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify(payload),
  });

  return parseResponse(
    response,
    "No se pudo abandonar el viaje"
  );
}

export async function transferTripAdministration(tripId, nuevoAdministradorId) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/transferir-administracion`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authHeaders()) },
    body: JSON.stringify({ nuevoAdministradorId }),
  });
  return parseResponse(response, "No se pudo transferir la administración.");
}

export async function getTripInvitationLink(tripId) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/enlace-invitacion`, { headers: await authHeaders() });
  return parseResponse(response, "No se pudo consultar el enlace.");
}

export async function createTripInvitationLink(tripId, renovar = false) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/enlace-invitacion`, {
    method: "POST", headers: { "Content-Type": "application/json", ...(await authHeaders()) },
    body: JSON.stringify({ renovar }),
  });
  return parseResponse(response, "No se pudo generar el enlace.");
}

export async function revokeTripInvitationLink(tripId) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/enlace-invitacion`, {
    method: "DELETE", headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudo revocar el enlace.");
}

export async function previewSharedInvitation(invitationToken) {
  const response = await fetch(`${API_BASE_URL}/invitaciones/enlaces/${encodeURIComponent(invitationToken)}`);
  return parseResponse(response, "No se pudo consultar la invitación.");
}

export async function joinTripByLink(invitationToken) {
  const response = await fetch(`${API_BASE_URL}/invitaciones/enlaces/${encodeURIComponent(invitationToken)}/unirse`, {
    method: "POST", headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudo completar la incorporación al viaje.");
}

export async function getNotifications() {
  const response = await fetch(`${API_BASE_URL}/notificaciones`, {
    headers: await authHeaders(),
  });

  return parseResponse(
    response,
    "No se pudieron obtener las notificaciones"
  );
}

export async function markNotificationAsRead(notificacionId) {
  const response = await fetch(
    `${API_BASE_URL}/notificaciones/${notificacionId}/read`,
    {
      method: "PATCH",
      headers: await authHeaders(),
    }
  );

  return parseResponse(
    response,
    "No se pudo marcar la notificación como leída"
  );
}

export async function markAllNotificationsAsRead() {
  const response = await fetch(
    `${API_BASE_URL}/notificaciones/read-all`,
    {
      method: "PATCH",
      headers: await authHeaders(),
    }
  );

  return parseResponse(
    response,
    "No se pudieron marcar las notificaciones como leídas"
  );
}

export async function uploadTripCover(tripId, archivo) {
  const token = await getStoredToken();
  const fileType = archivo.mimeType || archivo.type || "application/octet-stream";

  if (Platform.OS === "web") {
    const formData = new FormData();
    const safeName = archivo.fileName || archivo.name || "portada.jpg";

    if (archivo.file instanceof Blob || archivo.file instanceof File) {
      formData.append("archivo", archivo.file, safeName);
    } else if (archivo.uri && archivo.uri.startsWith("blob:")) {
      const response = await fetch(archivo.uri);
      const blob = await response.blob();
      formData.append("archivo", blob, safeName);
    } else {
      formData.append("archivo", archivo, safeName);
    }

    const response = await fetch(`${API_BASE_URL}/trips/${tripId}/cover`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });

    return parseResponse(response, "No se pudo subir la portada del viaje");
  }

  const file = new File(archivo.uri);
  const result = await file.upload(`${API_BASE_URL}/trips/${tripId}/cover`, {
    httpMethod: "POST",
    uploadType: UploadType.MULTIPART,
    fieldName: "archivo",
    mimeType: fileType,
    headers: { Authorization: `Bearer ${token}` },
  });

  if (result.status < 200 || result.status >= 300) {
    let mensaje = "No se pudo subir la portada del viaje";
    try {
      const parsed = JSON.parse(result.body);
      mensaje = parsed.detail || parsed.message || mensaje;
    } catch {}
    throw new Error(mensaje);
  }

  try {
    return JSON.parse(result.body);
  } catch {
    return result.body;
  }
}

export async function removeTripCover(tripId) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/cover`, {
    method: "DELETE",
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudo quitar la portada personalizada");
}

export async function generateTripCoverAI(tripId, prompt) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/cover/ai/generate`, {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: prompt?.trim() || null }),
  });
  return parseResponse(response, "No se pudo generar la imagen de portada");
}

export async function generateCoverPreviewAI({ title, destinations, prompt }) {
  const response = await fetch(`${API_BASE_URL}/trips/cover/ai/preview`, {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify({
      title: title?.trim() || null,
      destinations: destinations ?? [],
      prompt: prompt?.trim() || null,
    }),
  });
  return parseResponse(response, "No se pudo generar la imagen de portada");
}

export async function acceptTripCoverAI(tripId, imageBase64, mimeType) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/cover/ai/accept`, {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify({ imageBase64, mimeType }),
  });
  return parseResponse(response, "No se pudo establecer la portada generada");
}
export async function getPlanningPreferences(tripId) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/preferencias-planificacion`, {
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudieron cargar tus preferencias de planificación");
}

export async function getMyPlanningPreferences() {
  const response = await fetch(`${API_BASE_URL}/users/me/preferencias-planificacion`, {
    headers: await authHeaders(),
  });
  return parseResponse(response, "No se pudieron cargar tus viajes");
}

export async function savePlanningPreferences(tripId, payload) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/preferencias-planificacion`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify(payload),
  });
  return parseResponse(response, "No se pudieron guardar tus preferencias de planificación");
}


export async function getActivitySuggestionsContext(tripId) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/sugerencias-actividades/contexto`, {
    headers: await authHeaders(),
    cache: "no-store",
  });
  return parseResponse(response, "No se pudo cargar la información del asistente");
}

export async function getActivitySuggestions(tripId) {
  const response = await fetch(`${API_BASE_URL}/trips/${tripId}/sugerencias-actividades`, {
    headers: await authHeaders(),
    cache: "no-store",
  });
  return parseResponse(response, "No se pudieron cargar las sugerencias de actividades");
}

export async function requestActivitySuggestions(tripId, payload) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 35000);
  try {
    const response = await fetch(`${API_BASE_URL}/trips/${tripId}/sugerencias-actividades`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(await authHeaders()),
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    return await parseResponse(response, "No se pudieron generar las sugerencias");
  } catch (error) {
    if (error?.name === "AbortError") {
      const timeoutError = new Error(
        "El asistente tardó demasiado en responder. Podés intentar nuevamente o crear la actividad manualmente."
      );
      timeoutError.code = "AI_TIMEOUT";
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function discardActivitySuggestion(tripId, sugerenciaId) {
  const response = await fetch(
    `${API_BASE_URL}/trips/${tripId}/sugerencias-actividades/${sugerenciaId}/descartar`,
    {
      method: "POST",
      headers: await authHeaders(),
    }
  );
  return parseResponse(response, "No se pudo descartar la sugerencia");
}


export async function acceptActivitySuggestion(tripId, sugerenciaId, payload = {}) {
  const response = await fetch(
    `${API_BASE_URL}/trips/${tripId}/sugerencias-actividades/${sugerenciaId}/aceptar`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(await authHeaders()),
      },
      body: JSON.stringify(payload),
    }
  );
  return parseResponse(response, "No se pudo aceptar la sugerencia");
}

export async function getFreeItinerarySlots(tripId) {
  const response = await fetch(
    `${API_BASE_URL}/trips/${tripId}/sugerencias-actividades/franjas-libres`,
    {
      headers: await authHeaders(),
      cache: "no-store",
    }
  );
  return parseResponse(response, "No se pudieron detectar los días libres del itinerario");
}

export async function completeFreeItinerarySlots(tripId, payload) {
  const franjas = Math.max(1, payload?.Franjas?.length ?? 1);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 35000 * franjas);
  try {
    const response = await fetch(
      `${API_BASE_URL}/trips/${tripId}/sugerencias-actividades/completar-dias-libres`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(await authHeaders()),
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      }
    );
    return await parseResponse(response, "No se pudieron generar las sugerencias");
  } catch (error) {
    if (error?.name === "AbortError") {
      const timeoutError = new Error(
        "El asistente tardó demasiado en responder. Podés intentar nuevamente o crear las actividades manualmente."
      );
      timeoutError.code = "AI_TIMEOUT";
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function getActivitySuggestionPhotoSource(tripId, sugerenciaId) {
  const url = `${API_BASE_URL}/trips/${tripId}/sugerencias-actividades/${sugerenciaId}/foto`;
  const headers = await authHeaders();
  if (Platform.OS === "web") {
    const response = await fetch(url, { headers });
    if (!response.ok) throw new Error("No se pudo cargar la foto");
    return { uri: URL.createObjectURL(await response.blob()) };
  }
  return { uri: url, headers };
}

export async function createVotacionDesdeSugerencias(payload) {
  const response = await fetch(`${API_BASE_URL}/votaciones/desde-sugerencias`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify(payload),
  });
  return parseResponse(response, "No se pudo crear la votación");
}

function zonaHorariaLocal() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

export async function exportItinerary(tripId, { formato = "pdf", dias = [], nombreArchivo } = {}) {
  const params = new URLSearchParams({ formato });
  dias.forEach((idDia) => params.append("dias", String(idDia)));
  const zonaHoraria = zonaHorariaLocal();
  if (zonaHoraria) params.set("zonaHoraria", zonaHoraria);

  const url = `${API_BASE_URL}/trips/${tripId}/itinerario/exportar?${params.toString()}`;
  const nombre = nombreArchivo || `Itinerario.${formato}`;
  const mensajeError = "No se pudo exportar el itinerario";

  if (Platform.OS === "web") {
    const response = await fetch(url, { headers: await authHeaders(), cache: "no-store" });
    if (!response.ok) return parseResponse(response, mensajeError);

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = window.document.createElement("a");
    link.href = objectUrl;
    link.download = nombre;
    window.document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    return { uri: objectUrl, nombre, formato };
  }

  const carpeta = new Directory(Paths.cache, "exportaciones");
  if (!carpeta.exists) carpeta.create();
  const destino = new File(carpeta, nombre);

  try {
    const archivo = await File.downloadFileAsync(url, destino, {
      headers: await authHeaders(),
      idempotent: true,
    });
    return { uri: archivo.uri, nombre, formato };
  } catch {
    const response = await fetch(url, { headers: await authHeaders() });
    if (!response.ok) return parseResponse(response, mensajeError);
    throw new Error(`${mensajeError}. Intentá de nuevo.`);
  }
}
