// Estimation de l'énergie et des émissions de CO2 d'une réponse, avec des analogies parlantes.
//
// Priorité aux chiffres du fournisseur quand il en donne (OpenGateLLM / Albert : `usage.carbon`). Sinon, estimation
// selon la méthode publique d'EcoLogits (GenAI Impact) : énergie des GPU par token généré en fonction du nombre de
// paramètres actifs du modèle, + reste du serveur au prorata du temps de génération, × PUE du centre de données.
// Les coefficients ci-dessous sont ceux de https://ecologits.ai/latest/methodology/llm_inference/ (lot de 64 requêtes,
// GPU H100 80 Go, serveur 8 GPU de 1,2 kW hors GPU, poids en 16 bits).

const BATCH = 64;
const GPU_ALPHA = 1.17e-6; // Wh / token / milliard de paramètres actifs
const GPU_BETA = -1.12e-2;
const GPU_GAMMA = 4.05e-5; // Wh / token
const LAT_ALPHA = 6.78e-4; // s / token / milliard de paramètres actifs
const LAT_BETA = 3.12e-4;
const LAT_GAMMA = 1.94e-2;
const SERVER_W = 1200; // W, serveur hors GPU
const SERVER_GPUS = 8;
const GPU_MEM_GB = 80;
const DEFAULT_PUE = 1.2;

// Hypothèses pour un modèle de taille inconnue (modèles fermés : GPT, Claude, Gemini…) : fourchette large.
export const UNKNOWN_SIZE = { min: { total: 20, active: 20 }, max: { total: 400, active: 400 } };

// Intensité carbone de l'électricité, cycle de vie (gCO2e/kWh), lowcarbonpower.org (dernières données annuelles).
export const ZONES = {
  FRA: { label: "France", g: 45 },
  SWE: { label: "Suède", g: 39 },
  FIN: { label: "Finlande", g: 95 },
  EU: { label: "Union européenne", g: 201 },
  DEU: { label: "Allemagne", g: 302 },
  IRL: { label: "Irlande", g: 277 },
  NLD: { label: "Pays-Bas", g: 293 },
  USA: { label: "États-Unis", g: 338 },
  WOR: { label: "Moyenne mondiale", g: 402 },
};

// Analogies
const LED_W = 10; // ampoule LED équivalente 60 W « à l'ancienne »
const PHONE_WH = 15; // recharge complète d'un smartphone récent (batterie ~4 000–5 000 mAh)
const EV_WH_PER_KM = 150; // voiture électrique, ~15 kWh/100 km
const KETTLE_WH = 93; // chauffer 1 L d'eau de 20 à 100 °C (4,18 kJ/kg/K × 80 K)
const CAR_G_PER_KM = 96; // voiture neuve moyenne vendue en France, juin 2024 (SDES), 95,9 g/km

/** Taille d'un modèle (milliards de paramètres) déduite de son nom : { total, active } ou null. */
const KNOWN = [
  [/gpt-oss-120b/, 117, 5.1],
  [/gpt-oss-20b/, 21, 3.6],
  [/deepseek-(v3|r1|chat|reasoner)/, 671, 37],
  [/llama-?4-?scout/, 109, 17],
  [/llama-?4-?maverick/, 400, 17],
  [/mixtral-8x22b/, 141, 39],
  [/mixtral-8x7b/, 46.7, 12.9],
  [/(pixtral|mistral)-large/, 123, 123],
  [/(magistral|mistral|devstral)-small/, 24, 24],
  [/mistral-nemo/, 12, 12],
  [/codestral/, 22, 22],
  [/(mistral-tiny|open-mistral-7b|mistral-7b)/, 7.3, 7.3],
];

export function modelSize(id) {
  const n = String(id ?? "").toLowerCase();
  for (const [re, total, active] of KNOWN) if (re.test(n)) return { total, active };
  let m = n.match(/(\d+(?:\.\d+)?)b[-_]a(\d+(?:\.\d+)?)b/); // qwen3-30b-a3b, qwen3-235b-a22b
  if (m) return { total: +m[1], active: +m[2] };
  m = n.match(/(\d+)x(\d+(?:\.\d+)?)b/); // mélange d'experts n×s : ~2 experts actifs
  if (m) return { total: +m[1] * +m[2], active: Math.min(+m[1], 2) * +m[2] };
  m = n.match(/(?:^|[^a-z0-9.])(\d+(?:\.\d+)?)b(?![a-z0-9])/); // llama-3.3-70b, qwen2.5:7b, gemma-3-27b-it
  if (m && +m[1] > 0 && +m[1] < 2000) return { total: +m[1], active: +m[1] };
  return null;
}

/** Énergie (Wh) d'une génération selon EcoLogits. latencySec (mesuré) plafonne le temps de génération estimé. */
export function estimateWh({ outputTokens, total, active, latencySec, pue = DEFAULT_PUE }) {
  const t = Math.max(0, outputTokens || 0);
  if (!t) return 0;
  const perToken = GPU_ALPHA * Math.exp(GPU_BETA * BATCH) * active + GPU_GAMMA;
  const mem = (1.2 * total * 16) / 8;
  const gpus = 2 ** Math.ceil(Math.log2(Math.max(1, Math.ceil(mem / GPU_MEM_GB))));
  let lat = t * (LAT_ALPHA * active + LAT_BETA * BATCH + LAT_GAMMA);
  if (latencySec > 0) lat = Math.min(lat, latencySec);
  const serverWh = ((lat / 3600) * SERVER_W * (gpus / SERVER_GPUS)) / BATCH;
  return pue * (serverWh + gpus * t * perToken);
}

// ---- Méthode SAEF (SOMA AI Emission Factors) ------------------------------------------------------
// Forfaits d'énergie par 1 000 tokens générés, refroidissement compris (PUE 1,1 à 1,2), par classe de taille.
// Cas bas : GPU B200 « bonnes pratiques » ; cas haut : GPU H100 moyen. Source : arXiv 2606.10660, tableaux 1–2.
// Les GPU servent d'approximation du serveur entier : la méthode sous-estime donc le total (GPU ≈ 60 % du serveur).
export const SAEF_CLASSES = {
  A: { label: "petit modèle (≤ 10 milliards de paramètres)", low: 0.014, high: 0.04 },
  B: { label: "modèle moyen (jusqu'à 70 milliards, ou 13 à 22 milliards actifs)", low: 0.058, high: 0.162 },
  C: { label: "très grand modèle (plus de 70 milliards actifs, ou modèle fermé)", low: 0.073, high: 0.206 },
};

/** Classe SAEF d'un modèle. Les modèles de taille inconnue (fermés) sont classés C, comme le prévoit la méthode. */
export function saefClass(size) {
  if (!size) return "C";
  const moe = size.active < size.total;
  if (size.active <= 13) return moe || size.total <= 10 ? "A" : "B"; // Mixtral 8×7B (12,9 Md actifs) : A
  if (moe) return size.active <= 22 ? "B" : "C";
  return size.total <= 70 ? "B" : "C";
}

export const ENERGY_METHODS = {
  ecologits: { label: "EcoLogits (GenAI Impact)", short: "EcoLogits" },
  saef: { label: "SAEF (SOMA AI)", short: "SAEF" },
};

/** Zone électrique par défaut d'un fournisseur (lieu probable de ses centres de données). */
export function zoneForProvider(provider) {
  let host = "";
  try {
    host = new URL(provider?.baseUrl ?? "").hostname.toLowerCase();
  } catch {
    return "WOR";
  }
  if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1)/.test(host) || host.endsWith(".local") || !host.includes(".")) return "FRA";
  if (host.endsWith(".gouv.fr") || host.endsWith(".fr")) return "FRA";
  if (host.endsWith("mistral.ai")) return "SWE";
  if (/(openai\.com|anthropic\.com|googleapis\.com|groq\.com|openrouter\.ai|together\.xyz|fireworks\.ai|x\.ai|perplexity\.ai)$/.test(host)) return "USA";
  if (host.endsWith(".eu") || host.endsWith(".de")) return "EU";
  return "WOR";
}

/**
 * Bilan d'un tour de réponse (éventuellement plusieurs appels au modèle s'il a utilisé des outils).
 * @param {{rounds:{usage:object|null, chars:number, latencySec:number}[], provider:object, model:string, settings?:object}} o
 */
export function energyReport({ rounds, provider, model, settings = {} }) {
  let tokens = 0;
  let tokensEstimated = false;
  let latencySec = 0;
  let pWh = { min: 0, max: 0 };
  let pG = { min: 0, max: 0 };
  let providerEnergy = rounds.length > 0;
  let providerCo2 = rounds.length > 0;
  for (const r of rounds) {
    const out = r.usage?.outputTokens;
    if (out != null) tokens += out;
    else {
      tokens += Math.ceil((r.chars || 0) / 4); // ~4 caractères par token
      tokensEstimated = true;
    }
    latencySec += r.latencySec || 0;
    if (r.usage?.kWh) {
      pWh = { min: pWh.min + r.usage.kWh.min * 1000, max: pWh.max + r.usage.kWh.max * 1000 };
    } else providerEnergy = false;
    if (r.usage?.kgCO2eq) {
      pG = { min: pG.min + r.usage.kgCO2eq.min * 1000, max: pG.max + r.usage.kgCO2eq.max * 1000 };
    } else providerCo2 = false;
  }
  const size = modelSize(model);
  const zoneCode = settings.co2Zone && settings.co2Zone !== "auto" && ZONES[settings.co2Zone] ? settings.co2Zone : zoneForProvider(provider);
  const zone = ZONES[zoneCode];

  const method = ENERGY_METHODS[settings.energyMethod] ? settings.energyMethod : "ecologits";
  const preferProvider = settings.energyPreferProvider !== false;
  let wh;
  let source;
  let saef = null;
  if (preferProvider && providerEnergy && pWh.max > 0) {
    wh = pWh;
    source = "provider";
  } else if (method === "saef") {
    source = "estimate";
    saef = saefClass(size);
    const c = SAEF_CLASSES[saef];
    wh = { min: (tokens / 1000) * c.low, max: (tokens / 1000) * c.high };
  } else {
    source = "estimate";
    if (size) {
      const v = estimateWh({ outputTokens: tokens, ...size, latencySec });
      wh = { min: v, max: v };
    } else {
      wh = {
        min: estimateWh({ outputTokens: tokens, ...UNKNOWN_SIZE.min, latencySec }),
        max: estimateWh({ outputTokens: tokens, ...UNKNOWN_SIZE.max, latencySec }),
      };
    }
  }
  const useProviderCo2 = preferProvider && providerCo2 && pG.max > 0;
  const g = useProviderCo2 ? pG : { min: (wh.min * zone.g) / 1000, max: (wh.max * zone.g) / 1000 };
  const mid = (r) => (r.min > 0 && r.max > 0 ? Math.sqrt(r.min * r.max) : (r.min + r.max) / 2);
  return {
    v: 1,
    wh: { ...wh, mid: mid(wh) },
    g: { ...g, mid: mid(g) },
    source,
    method: source === "provider" ? "provider" : method,
    saefClass: saef,
    co2Source: useProviderCo2 ? "provider" : "zone",
    zone: zoneCode,
    tokens,
    tokensEstimated,
    size,
    model,
    providerName: provider?.name || "",
  };
}

// ---- Mise en forme ---------------------------------------------------------------------------------

const nf = (n, d = 2) => n.toLocaleString("fr-FR", { maximumSignificantDigits: d });

export function formatWh(wh) {
  if (wh <= 0) return "0 Wh";
  if (wh < 0.001) return "< 0,001 Wh";
  if (wh >= 1000) return `${nf(wh / 1000)} kWh`;
  return `${nf(wh)} Wh`;
}

export function formatG(g) {
  if (g <= 0) return "0 g CO₂e";
  if (g < 0.001) return "< 0,001 g CO₂e";
  if (g >= 1000) return `${nf(g / 1000)} kg CO₂e`;
  return `${nf(g)} g CO₂e`;
}

export const formatRange = (r, fmt) => (Math.abs(r.max - r.min) / Math.max(r.max, 1e-12) < 0.05 ? `≈ ${fmt(r.mid ?? r.max)}` : `${fmt(r.min)} à ${fmt(r.max)}`);

function duration(sec) {
  if (sec < 1) return "moins d'une seconde";
  if (sec < 90) return `${Math.round(sec)} s`;
  if (sec < 5400) return `${Math.round(sec / 60)} min`;
  return `${nf(sec / 3600)} h`;
}

function distance(m) {
  if (m < 1) return `${nf(m * 100)} cm`;
  if (m < 1000) return `${nf(m)} m`;
  return `${nf(m / 1000)} km`;
}

/** Analogies pour une énergie (Wh) et des émissions (g CO2e). La première est la plus parlante. */
export function analogies(wh, g) {
  const out = [`une ampoule LED de ${LED_W} W allumée ${duration((wh / LED_W) * 3600)}`];
  out.push(`${nf((wh / PHONE_WH) * 100)} % d'une recharge complète de smartphone (≈ ${PHONE_WH} Wh)`);
  out.push(`${distance((wh / EV_WH_PER_KM) * 1000)} en voiture électrique (≈ ${EV_WH_PER_KM / 10} kWh/100 km)`);
  if (wh >= 5) out.push(`${nf((wh / KETTLE_WH) * 100)} % de l'énergie pour faire bouillir 1 L d'eau (≈ ${KETTLE_WH} Wh)`);
  if (g > 0) out.push(`pour le CO₂ : ${distance((g / CAR_G_PER_KM) * 1000)} parcourus par une voiture neuve moyenne (≈ ${nf(CAR_G_PER_KM)} g CO₂/km)`);
  return out;
}

/** Somme de plusieurs bilans (conversation). */
export function sumReports(reports) {
  const s = { wh: 0, g: 0, n: 0 };
  for (const r of reports) {
    if (!r?.wh) continue;
    s.wh += r.wh.mid;
    s.g += r.g.mid;
    s.n++;
  }
  return s;
}
