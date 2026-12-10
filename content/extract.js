// Injecté à la demande (scripting.executeScript, jamais en permanence) dans l'onglet actif :
// renvoie le titre, l'adresse, la sélection et le texte lisible de la page.
// Aucun accès réseau, aucune modification de la page. Les champs de formulaire (mots de passe…)
// ne font pas partie du texte lisible (innerText) et ne sont donc jamais lus.
// La dernière expression du fichier est la valeur renvoyée à l'extension.
(() => {
  const MAX = 1_000_000; // la page de l'extension tronque ensuite selon l'usage (chat ou base documentaire)
  const clean = (s) =>
    String(s ?? "")
      .replace(/ /g, " ")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  const textOf = (n) => (n ? (typeof n.innerText === "string" ? n.innerText : n.textContent) : "");
  let selection = "";
  try {
    selection = clean(globalThis.getSelection?.()?.toString());
  } catch {
    /* page sans sélection accessible */
  }
  const body = textOf(document.body);
  // Contenu principal (article, main) s'il porte l'essentiel du texte : évite menus et pieds de page.
  const main = [...document.querySelectorAll("article, main, [role=main]")]
    .map(textOf)
    .sort((a, b) => b.length - a.length)[0];
  const text = main && main.length > 500 && main.length > 0.3 * body.length ? main : body;
  return {
    title: String(document.title || "").trim(),
    url: String(location.href),
    lang: document.documentElement?.lang || "",
    selection: clean(selection).slice(0, MAX),
    text: clean(text).slice(0, MAX),
  };
})();
