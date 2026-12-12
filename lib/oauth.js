// Feature 028 : connexion OAuth aux serveurs MCP (spécification d'autorisation MCP) :
//   métadonnées de la ressource protégée (RFC 9728) → serveur d'autorisation (RFC 8414 / OpenID Connect Discovery)
//   → enregistrement dynamique du client (RFC 7591) si proposé → code d'autorisation + PKCE S256 (OAuth 2.1),
//   paramètre « resource » (RFC 8707) = serveur MCP → jetons, renouvelés avant expiration.
// Les appels réseau passent par `fetch` (injectable pour les tests). Aucun secret n'est journalisé.
import { isLocalHost } from "./util.js";

export class OAuthError extends Error {
  constructor(message) {
    super(message);
    this.name = "OAuthError";
  }
}

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const randomString = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));

/** Exige HTTPS, sauf pour une adresse locale (serveur de développement). */
export function assertSecure(url, what) {
  let u;
  try {
    u = new URL(url);
  } catch {
    throw new OAuthError(`${what} : adresse invalide.`);
  }
  if (u.protocol !== "https:" && !(u.protocol === "http:" && isLocalHost(u.hostname))) throw new OAuthError(`${what} : HTTPS obligatoire (${u.origin}).`);
  return u;
}

/** En-tête WWW-Authenticate (schéma Bearer) → { resource_metadata, scope, error }. */
export function parseWwwAuthenticate(h) {
  const out = {};
  const s = String(h ?? "");
  if (!/^\s*bearer\b/i.test(s)) return out;
  for (const m of s.matchAll(/([a-z_]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^\s,]+))/gi)) out[m[1].toLowerCase()] = (m[2] ?? m[3]).replace(/\\(.)/g, "$1");
  return out;
}

async function getJson(fetch, url, signal) {
  const res = await fetch(url, { headers: { Accept: "application/json" }, signal });
  if (!res.ok) return null;
  try {
    return await res.json();
  } catch {
    return null;
  }
}

const wellKnown = (base, name) => {
  const u = new URL(base);
  const path = u.pathname.replace(/\/$/, "");
  return [...new Set([`${u.origin}/.well-known/${name}${path === "" ? "" : path}`, `${u.origin}/.well-known/${name}`])];
};

/**
 * Découvre le serveur d'autorisation d'un serveur MCP.
 * @returns {{ issuer, resource, scope, prmFound:boolean }}
 */
export async function discoverResource(mcpUrl, { fetch = globalThis.fetch, wwwAuthenticate = "", signal } = {}) {
  const hint = parseWwwAuthenticate(wwwAuthenticate);
  const candidates = hint.resource_metadata ? [hint.resource_metadata] : wellKnown(mcpUrl, "oauth-protected-resource");
  for (const url of candidates) {
    assertSecure(url, "Métadonnées du serveur MCP");
    const prm = await getJson(fetch, url, signal);
    if (prm?.authorization_servers?.length) {
      const issuer = String(prm.authorization_servers[0]);
      assertSecure(issuer, "Serveur d'autorisation");
      return { issuer, resource: String(prm.resource || mcpUrl), scope: hint.scope || (prm.scopes_supported ?? []).join(" "), prmFound: true };
    }
  }
  // Anciennes versions de la spécification : le serveur MCP est son propre serveur d'autorisation
  return { issuer: new URL(mcpUrl).origin, resource: mcpUrl, scope: hint.scope || "", prmFound: false };
}

/** Métadonnées du serveur d'autorisation (RFC 8414, puis OpenID Connect). */
export async function discoverAuthServer(issuer, { fetch = globalThis.fetch, signal } = {}) {
  assertSecure(issuer, "Serveur d'autorisation");
  for (const url of [...wellKnown(issuer, "oauth-authorization-server"), ...wellKnown(issuer, "openid-configuration")]) {
    const m = await getJson(fetch, url, signal);
    if (m?.authorization_endpoint && m?.token_endpoint) {
      assertSecure(m.authorization_endpoint, "Page de connexion");
      assertSecure(m.token_endpoint, "Délivrance des jetons");
      if (m.registration_endpoint) assertSecure(m.registration_endpoint, "Enregistrement du client");
      const methods = m.code_challenge_methods_supported;
      if (Array.isArray(methods) && !methods.includes("S256")) throw new OAuthError("Le serveur d'autorisation ne prend pas en charge PKCE (S256) : connexion refusée.");
      return { issuer: m.issuer || issuer, authorizationEndpoint: m.authorization_endpoint, tokenEndpoint: m.token_endpoint, registrationEndpoint: m.registration_endpoint || null };
    }
  }
  throw new OAuthError(`Aucune métadonnée OAuth trouvée pour ${issuer}.`);
}

export async function registerClient(meta, { redirectUri, fetch = globalThis.fetch, signal } = {}) {
  if (!meta.registrationEndpoint) throw new OAuthError("Ce serveur n'accepte pas l'enregistrement automatique : saisissez un identifiant client (fourni par le service).");
  const res = await fetch(meta.registrationEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ client_name: "AI Chat Sidebar (Firefox)", redirect_uris: [redirectUri], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" }),
    signal,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.client_id) throw new OAuthError(`Enregistrement du client refusé (HTTP ${res.status}${j.error ? ` : ${j.error}` : ""}).`);
  return { clientId: String(j.client_id), clientSecret: j.client_secret ? String(j.client_secret) : "" };
}

export async function pkce() {
  const verifier = randomString(48);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  return { verifier, challenge: b64url(digest) };
}

export function authorizeUrl(meta, { clientId, redirectUri, challenge, state, scope, resource }) {
  const u = new URL(meta.authorizationEndpoint);
  const p = { response_type: "code", client_id: clientId, redirect_uri: redirectUri, code_challenge: challenge, code_challenge_method: "S256", state, resource };
  if (scope) p.scope = scope;
  for (const [k, v] of Object.entries(p)) u.searchParams.set(k, v);
  return u.href;
}

export function parseRedirect(url, expectedState) {
  const u = new URL(url);
  const q = u.searchParams;
  if (q.get("error")) throw new OAuthError(q.get("error") === "access_denied" ? "Connexion refusée." : `Connexion impossible : ${q.get("error_description") || q.get("error")}.`);
  if (q.get("state") !== expectedState) throw new OAuthError("Réponse de connexion invalide (state différent) : connexion abandonnée.");
  if (!q.get("code")) throw new OAuthError("Réponse de connexion sans code d'autorisation.");
  return q.get("code");
}

async function tokenRequest(meta, params, { fetch = globalThis.fetch, signal } = {}) {
  const res = await fetch(meta.tokenEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams(Object.fromEntries(Object.entries(params).filter(([, v]) => v))).toString(),
    signal,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.access_token) throw new OAuthError(`Jeton refusé (HTTP ${res.status}${j.error ? ` : ${j.error}` : ""}).`);
  return {
    accessToken: String(j.access_token),
    refreshToken: j.refresh_token ? String(j.refresh_token) : params.refresh_token || "",
    expiresAt: Number(j.expires_in) > 0 ? Date.now() + Number(j.expires_in) * 1000 : null,
    scope: j.scope ? String(j.scope) : params.scope || "",
  };
}

/** Échange du code contre les jetons. */
export const exchangeCode = (meta, o, opts) =>
  tokenRequest(meta, { grant_type: "authorization_code", code: o.code, code_verifier: o.verifier, client_id: o.clientId, client_secret: o.clientSecret, redirect_uri: o.redirectUri, resource: o.resource }, opts);

/** Renouvellement (jeton de renouvellement). */
export const refreshTokens = (oauth, opts) =>
  tokenRequest(oauth, { grant_type: "refresh_token", refresh_token: oauth.refreshToken, client_id: oauth.clientId, client_secret: oauth.clientSecret, resource: oauth.resource, scope: oauth.scope }, opts);

export const needsRefresh = (oauth, now = Date.now()) => !!oauth?.accessToken && !!oauth.expiresAt && oauth.expiresAt - now < 60_000;

/**
 * Connexion complète. `launch(url)` ouvre la page de connexion et renvoie l'adresse de retour (identity.launchWebAuthFlow).
 * @returns l'enregistrement `oauth` à conserver avec le serveur MCP (jetons à chiffrer)
 */
export async function login({ mcpUrl, resourceInfo, launch, redirectUri, clientId = "", clientSecret = "", fetch = globalThis.fetch, signal }) {
  const info = resourceInfo ?? (await discoverResource(mcpUrl, { fetch, signal }));
  const meta = await discoverAuthServer(info.issuer, { fetch, signal });
  const client = clientId ? { clientId, clientSecret } : await registerClient(meta, { redirectUri, fetch, signal });
  const { verifier, challenge } = await pkce();
  const state = randomString(16);
  const back = await launch(authorizeUrl(meta, { clientId: client.clientId, redirectUri, challenge, state, scope: info.scope, resource: info.resource }));
  if (!back) throw new OAuthError("Connexion annulée.");
  const code = parseRedirect(back, state);
  const tokens = await exchangeCode(meta, { code, verifier, clientId: client.clientId, clientSecret: client.clientSecret, redirectUri, resource: info.resource }, { fetch, signal });
  return { ...meta, resource: info.resource, scope: tokens.scope || info.scope, clientId: client.clientId, clientSecret: client.clientSecret, ...tokens };
}
