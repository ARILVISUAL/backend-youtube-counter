// Serveur ARIL : compteur de vues + liste des vidéos de la playlist YouTube.
//   /api/views   -> { total }
//   /api/videos  -> { total, videos: [{ id, chaine, titre }] }
import { createServer } from "node:http";

// Variables réglées dans Render, onglet Environment. Ne jamais écrire la clé ici.
const { API_KEY, PLAYLIST_ID, PORT = 3000 } = process.env;
const API = process.env.YOUTUBE_API_URL || "https://www.googleapis.com/youtube/v3";
const DUREE = 10 * 60 * 1000; // la playlist est relue au maximum toutes les 10 minutes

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
  const videos = [];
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
    }
  }
  return { total, videos };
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
  if (route !== "/api/views" && route !== "/api/videos") return repondre(404, { erreur: "Adresse inconnue" });
  try {
    const d = await donnees();
    repondre(200, route === "/api/views" ? { total: d.total } : d);
  } catch (e) {
    console.error(e.message);
    repondre(500, { erreur: e.message });
  }
}).listen(PORT, () => console.log("Serveur ARIL prêt"));
