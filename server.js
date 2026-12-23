// Serveur ARIL : compteur de vues + liste des vidéos de la playlist YouTube.
//   /api/views   -> { total }
//   /api/videos  -> { total, videos: [{ id, chaine, titre }] }
//   /api/credits -> { credits: [{ id, lignes }] }, les lignes des descriptions qui citent Maxime Cherifi
import { createServer } from "node:http";

// Variables réglées dans Render, onglet Environment. Ne jamais écrire la clé ici.
const { API_KEY, PLAYLIST_ID, PORT = 3000 } = process.env;
const API = process.env.YOUTUBE_API_URL || "https://www.googleapis.com/youtube/v3";
const DUREE = 10 * 60 * 1000; // la playlist est relue au maximum toutes les 10 minutes

// Lignes de la description qui citent Maxime, avec les deux d'avant (le poste est parfois écrit au-dessus)
const NOM = /ch[eé]rifi|maxime[ _.]*chrf/i;
function mentions(texte) {
  const l = (texte || "").split("\n").map(x => x.trim()).filter(Boolean);
  return l.flatMap((x, i) => NOM.test(x) ? [l.slice(Math.max(0, i - 2), i + 1).map(y => y.slice(0, 400))] : []);
}

let cache = null, date = 0, enCours = null;

async function youtube(route, params) {
  const r = await fetch(API + "/" + route + "?" + new URLSearchParams({ ...params, key: API_KEY }));
  if (!r.ok) throw new Error("YouTube a répondu " + r.status + " sur " + route);
  return r.json();
}

async function lire() {
  if (!API_KEY || !PLAYLIST_ID) throw new Error("API_KEY ou PLAYLIST_ID manque dans Render, onglet Environment");
  const ajouts = [];
  let page = "";
  do {
    const d = await youtube("playlistItems", { part: "contentDetails,snippet", playlistId: PLAYLIST_ID, maxResults: 50, ...(page && { pageToken: page }) });
    ajouts.push(...d.items.map(i => ({ id: i.contentDetails.videoId, le: i.snippet.publishedAt })));
    page = d.nextPageToken || "";
  } while (page);

  // Les derniers ajouts à la playlist en premier
  const ids = [...new Set(ajouts.sort((a, b) => b.le.localeCompare(a.le)).map(a => a.id))];
  const videos = [], credits = [];
  let total = 0;
  for (let i = 0; i < ids.length; i += 50) {
    const lot = ids.slice(i, i + 50);
    const d = await youtube("videos", { part: "snippet,statistics", id: lot.join(",") });
    const trouvees = new Map(d.items.map(v => [v.id, v]));
    for (const id of lot) {
      const v = trouvees.get(id);
      if (!v) continue; // vidéo privée ou supprimée
      total += Number(v.statistics.viewCount || 0);
      videos.push({ id, chaine: v.snippet.channelTitle, titre: v.snippet.title });
      const lignes = mentions(v.snippet.description);
      if (lignes.length) credits.push({ id, lignes });
    }
  }
  return { total, videos, credits };
}

async function donnees() {
  if (cache && Date.now() - date < DUREE) return cache;
  enCours ??= lire().then(d => { cache = d; date = Date.now(); return d; }).finally(() => { enCours = null; });
  try { return await enCours; }
  catch (e) { if (cache) return cache; throw e; } // en cas de panne, on garde la dernière version
}

createServer(async (req, res) => {
  const route = req.url.split("?")[0];
  const repondre = (code, objet) => {
    res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" });
    res.end(JSON.stringify(objet));
  };
  if (route === "/") return repondre(200, { ok: true });
  if (!["/api/views", "/api/videos", "/api/credits"].includes(route)) return repondre(404, { erreur: "Adresse inconnue" });
  try {
    const d = await donnees();
    if (route === "/api/views") repondre(200, { total: d.total });
    else if (route === "/api/credits") repondre(200, { credits: d.credits });
    else repondre(200, { total: d.total, videos: d.videos });
  } catch (e) {
    console.error(e.message);
    repondre(500, { erreur: e.message });
  }
}).listen(PORT, () => console.log("Serveur ARIL prêt"));
