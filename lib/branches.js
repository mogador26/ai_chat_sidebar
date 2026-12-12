// Feature 025 : modifier une question et relancer. La suite de la conversation à partir d'une question peut avoir
// plusieurs versions : conv.branches[i] = { versions: [tail | null], current }, où la version courante (null) est
// celle de conv.messages, et chaque version mise de côté = { messages, branches } (versions plus loin comprises).

function takeTail(conv, i) {
  const branches = {};
  for (const k of Object.keys(conv.branches ?? {})) {
    if (Number(k) > i) {
      branches[k] = conv.branches[k];
      delete conv.branches[k];
    }
  }
  return { messages: conv.messages.slice(i), branches };
}

function dropStaleSummary(conv, i) {
  if (conv.summary && conv.summary.upTo > i) delete conv.summary;
}

/** Remplace la question i (et tout ce qui suit) par `msg` ; l'ancienne suite devient une version. */
export function editAt(conv, i, msg) {
  conv.branches ??= {};
  const entry = conv.branches[i] ?? { versions: [null], current: 0 };
  entry.versions[entry.current] = takeTail(conv, i);
  entry.versions.push(null);
  entry.current = entry.versions.length - 1;
  conv.branches[i] = entry;
  conv.messages = [...conv.messages.slice(0, i), msg];
  dropStaleSummary(conv, i);
  return conv;
}

/** Affiche la version k de la suite à partir de la question i. */
export function switchVersion(conv, i, k) {
  const entry = conv.branches?.[i];
  if (!entry || k === entry.current || k < 0 || k >= entry.versions.length || !entry.versions[k]) return conv;
  entry.versions[entry.current] = takeTail(conv, i);
  const tail = entry.versions[k];
  entry.versions[k] = null;
  entry.current = k;
  conv.messages = [...conv.messages.slice(0, i), ...tail.messages];
  Object.assign(conv.branches, tail.branches);
  dropStaleSummary(conv, i);
  return conv;
}

export function versionInfo(conv, i) {
  const e = conv?.branches?.[i];
  return e && e.versions.length > 1 ? { current: e.current, total: e.versions.length } : null;
}

/** Contenu à envoyer pour la question modifiée : nouveau texte + contexte joint d'origine (page, fichiers). */
export function rebuildContent(orig, text) {
  return text + (orig.suffix ?? "");
}
