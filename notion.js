// netlify/functions/notion.js — Formation Champions Notion (Nutripure)
// Variables d'environnement requises : NOTION_TOKEN, NOTION_SUIVI_DB
//
// Base "Suivi Champions" — propriétés attendues :
//   Nom              (Titre)
//   Email            (E-mail)
//   Service          (Texte)
//   Date de début    (Date)
//   Progression      (Nombre)      → pourcentage 0-100
//   Étapes           (Texte)       → ex. "3 / 12"
//   Modules validés  (Texte)       → ex. "M1, M2"
//   Dernière activité (Date)
//   Terminé          (Case à cocher)

const NOTION_API = "https://api.notion.com/v1";

function getHeaders() {
  return {
    "Authorization": `Bearer ${process.env.NOTION_TOKEN}`,
    "Content-Type": "application/json",
    "Notion-Version": "2022-06-28",
  };
}

async function notionFetch(path, method = "GET", body = null) {
  const opts = { method, headers: getHeaders() };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(`${NOTION_API}${path}`, opts);
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || `Notion API error on ${path}`);
  return data;
}

const capitalize = s =>
  (s || "").split(" ").map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(" ");

async function handleRegister(body) {
  const prenom = capitalize((body.prenom || "").trim());
  const nom = capitalize((body.nom || "").trim());
  const service = (body.service || "").trim();
  const email = (body.email || "").trim();
  const nomComplet = `${prenom} ${nom}`.trim();
  const now = new Date().toISOString();

  const page = await notionFetch("/pages", "POST", {
    parent: { database_id: process.env.NOTION_SUIVI_DB },
    icon: { type: "emoji", emoji: "🎖️" },
    properties: {
      "Nom":               { title:     [{ text: { content: nomComplet } }] },
      "Email":             { email },
      "Service":           { rich_text: [{ text: { content: service } }] },
      "Date de début":     { date: { start: now } },
      "Progression":       { number: 0 },
      "Étapes":            { rich_text: [{ text: { content: "0 / 12" } }] },
      "Dernière activité": { date: { start: now } },
      "Terminé":           { checkbox: false },
    },
  });

  return { championId: page.id, nomComplet };
}

async function handleProgress(body) {
  const { championId, etapesDone, etapesTotal, pct, modules, termine } = body;
  if (!championId) throw new Error("championId manquant");
  const now = new Date().toISOString();

  const props = {
    "Progression":       { number: typeof pct === "number" ? pct : 0 },
    "Étapes":            { rich_text: [{ text: { content: `${etapesDone || 0} / ${etapesTotal || 12}` } }] },
    "Modules validés":   { rich_text: [{ text: { content: modules || "" } }] },
    "Dernière activité": { date: { start: now } },
    "Terminé":           { checkbox: !!termine },
  };
  if (termine) props["Date de fin"] = { date: { start: now } };

  await notionFetch(`/pages/${championId}`, "PATCH", { properties: props });
  return { ok: true };
}

exports.handler = async (event) => {
  const cors = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };

  if (event.httpMethod === "OPTIONS") return { statusCode: 200, headers: cors, body: "" };
  if (event.httpMethod !== "POST") return { statusCode: 405, headers: cors, body: "Method Not Allowed" };

  try {
    const body = JSON.parse(event.body || "{}");
    const { action } = body;
    let result;
    if (action === "register")      result = await handleRegister(body);
    else if (action === "progress") result = await handleProgress(body);
    else throw new Error(`Action inconnue : ${action}`);

    return {
      statusCode: 200,
      headers: { ...cors, "Content-Type": "application/json" },
      body: JSON.stringify(result),
    };
  } catch (err) {
    console.error("Notion function error:", err);
    return {
      statusCode: 500,
      headers: { ...cors, "Content-Type": "application/json" },
      body: JSON.stringify({ error: err.message }),
    };
  }
};
