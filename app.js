// Client approval page (Youtopia Atelier, 8 Dec 2026).
// The private link carries the client's key after "#k=". The fragment never reaches
// any server log; the key goes only to POSTOPIA's cloud in a header.
"use strict";

const API = "https://wnpuaeuvurppmtyhltlt.supabase.co/functions/v1/postopia-review";
const TZ = "Asia/Dubai";
const RELOAD_AFTER_MS = 60 * 60 * 1000;   // file links last 6 h; refresh well before

const key = new URLSearchParams(location.hash.slice(1)).get("k") || "";
const state = { client: null, items: [], tab: "waiting", loadedAt: 0 };
const $ = (id) => document.getElementById(id);

// ── small helpers ──────────────────────────────────────────────────────────
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k === "text") n.textContent = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid);
  return n;
}

function when(iso, withTime = true) {
  if (!iso) return null;
  const parts = new Intl.DateTimeFormat("es", {
    weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit",
    hourCycle: "h23", timeZone: TZ,
  }).formatToParts(new Date(iso));
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  const day = `${p.weekday} ${p.day} de ${p.month}`;
  return withTime ? `${day}, ${p.hour}:${p.minute}` : day;
}
function shortDay(iso) {
  return new Intl.DateTimeFormat("es", { day: "numeric", month: "long", timeZone: TZ }).format(new Date(iso));
}

let toastTimer = 0;
function toast(text, bad = false) {
  const t = $("toast");
  t.textContent = text;
  t.classList.toggle("bad", bad);
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 4200);
}

async function api(action, body = {}) {
  let r;
  try {
    r = await fetch(API, {
      method: "POST",
      headers: { "content-type": "application/json", "x-review-key": key },
      body: JSON.stringify({ ...body, action }),
      cache: "no-store",
    });
  } catch (_) {
    return { ok: false, offline: true, error: "No pude conectarme. Revisa tu conexión y prueba otra vez." };
  }
  let data = {};
  try { data = await r.json(); } catch (_) { data = {}; }
  if (!r.ok && data.ok !== false) data = { ok: false, error: "Algo falló. Prueba otra vez en un momento." };
  if (r.status === 401) data.badLink = true;
  return data;
}

const KIND = { script: "✍️ Guion", reel: "🎬 Reel", photo: "🖼️ Foto", carousel: "🖼️ Carrusel", blog: "📝 Artículo" };
const isWaiting = (it) => it.status === "waiting";

// ── page states ────────────────────────────────────────────────────────────
function problem(big, text, retry) {
  const list = $("list");
  list.replaceChildren(el("div", { class: "problem" },
    el("span", { class: "big", "aria-hidden": "true", text: big }),
    el("p", { text }),
    retry ? el("button", { type: "button", class: "btn yes", text: "Probar otra vez", onclick: load }) : null));
  list.setAttribute("aria-busy", "false");
}

async function load() {
  if (!key) {
    $("lead").textContent = "";
    return problem("🔗", "A este enlace le falta una parte. Pídele a Ana que te lo envíe otra vez.");
  }
  $("list").setAttribute("aria-busy", "true");
  const res = await api("list");
  if (!res.ok) {
    $("lead").textContent = "";
    if (res.badLink) return problem("🔗", "Este enlace ya no funciona. Pídele a Ana uno nuevo.");
    return problem("☁️", res.error || "No pude cargar tus publicaciones.", true);
  }
  state.client = res.client;
  state.items = res.items || [];
  state.loadedAt = Date.now();
  const first = (state.client?.name || "").split(" ")[0];
  $("hi").textContent = first ? `Hola, ${first} 🌿` : "Hola 🌿";
  $("brand").textContent = state.client?.handle || "Tus publicaciones";
  document.title = first ? `Publicaciones de ${first}` : "Tus publicaciones";
  $("lead").textContent = "Aquí tienes lo próximo para tu Instagram. Primero apruebas el guion; con tu OK hago el video y te lo muestro aquí. Dime si cada cosa está lista o qué te gustaría cambiar.";
  // open the tab that has something in it
  const waiting = state.items.filter(isWaiting).length;
  if (state.tab === "waiting" && !waiting && state.items.length) state.tab = "answered";
  if (state.tab === "answered" && waiting === state.items.length) state.tab = "waiting";
  render();
}

function counts() {
  const w = state.items.filter(isWaiting).length;
  $("n-waiting").textContent = `(${w})`;
  $("n-answered").textContent = `(${state.items.length - w})`;
}

function render() {
  $("tabs").hidden = false;
  for (const b of document.querySelectorAll(".tab")) {
    b.setAttribute("aria-pressed", String(b.dataset.tab === state.tab));
  }
  counts();
  const shown = state.items.filter((it) => (state.tab === "waiting") === isWaiting(it));
  const list = $("list");
  if (!shown.length) {
    list.replaceChildren(el("div", { class: "empty" },
      el("span", { class: "big", "aria-hidden": "true", text: state.tab === "waiting" ? "✨" : "🗂️" }),
      el("p", { text: state.tab === "waiting"
        ? "Todo al día. No hay nada esperando tu respuesta."
        : "Todavía no respondiste nada." })));
  } else {
    list.replaceChildren(...shown.map(card));
  }
  list.setAttribute("aria-busy", "false");
  for (const c of list.querySelectorAll(".caption-text.clamp")) fitClamp(c);
}

// ── one publication ────────────────────────────────────────────────────────
// A long text with a "Ver todo" button when it does not fit.
function textBlock(heading, body, clamp) {
  const text = el("p", { class: `caption-text${clamp ? " clamp" : ""}`, text: body });
  const more = el("button", { type: "button", class: "more", hidden: true, "aria-expanded": "false", text: "Ver todo el texto" });
  more.addEventListener("click", () => {
    const open = text.classList.toggle("clamp");
    more.textContent = open ? "Ver todo el texto" : "Ver menos";
    more.setAttribute("aria-expanded", String(!open));
  });
  return el("section", { class: "caption" }, el("h3", { text: heading }), text, more);
}

// A script reads as beats: "1. Gancho" titles, then one line per role, each marked by
// its emoji: 🎙️ what she says, 💬 the English subtitle, ✏️ what the pencil draws.
// Built with textContent only, never HTML.
const ROLE = [["🎙️", "say"], ["🎙", "say"], ["💬", "sub"], ["✏️", "draw"], ["✏", "draw"]];
function scriptBlock(body) {
  const box = el("div", { class: "script" });
  for (const raw of body.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (/^\d+\.\s/.test(line)) { box.append(el("h4", { text: line })); continue; }
    const role = ROLE.find(([e]) => line.startsWith(e));
    if (role) {
      const text = line.slice(role[0].length).replace(/^️/, "").trim();
      box.append(el("p", { class: `line ${role[1]}` },
        el("span", { class: "mark", "aria-hidden": "true", text: role[0] }), el("span", { text })));
    } else {
      box.append(el("p", { class: "line intro", text: line }));
    }
  }
  return el("section", { class: "caption" }, el("h3", { text: "Guion" }),
    el("p", { class: "legend", text: "🎙️ lo que dices · 💬 subtítulo en inglés · ✏️ lo que se dibuja" }), box);
}

function card(it) {
  const date = when(it.publish_at);
  const isScript = it.kind === "script";
  // 14 Dec 2026: approving a finished reel or carousel publishes it by itself
  // at this date (POSTOPIA cloud, client_gate), so the label says so.
  const dateLabel = it.status === "published" ? "Publicada el" : isScript ? "Saldría el" : "Se publica el";
  const meta = el("div", { class: "meta" },
    el("span", { class: "pill", text: KIND[it.kind] || it.kind }),
    it.version > 1 && isWaiting(it) ? el("span", { class: "pill new", text: "Nueva versión con tus cambios" }) : null,
    date ? el("span", { text: `📅 ${dateLabel} ${date}` }) : null);

  const media = el("div", { class: "media" }, ...(it.media || []).map((m, i) => {
    if (!m.url) return el("p", { class: "details", text: "Este archivo no cargó. Recarga la página." });
    if (m.type === "video") {
      const v = el("video", {
        src: m.url, controls: true, playsinline: true, preload: "none",
        poster: i === 0 && it.poster ? it.poster : null,
        "aria-label": `Video: ${it.title}`,
      });
      v.addEventListener("error", onMediaError, { once: true });
      return v;
    }
    return el("img", { src: m.url, alt: `Imagen ${i + 1} de ${it.title}`, loading: "lazy" });
  }));

  // a script is read in full; an article body is long, so it starts folded
  const body = !it.body ? null
    : isScript ? scriptBlock(it.body)
    : textBlock(it.kind === "blog" ? "Artículo" : "Texto", it.body, true);
  const caption = it.caption || !isScript
    ? textBlock(it.kind === "blog" ? "Resumen" : "Texto de la publicación", it.caption || "(sin texto)", true)
    : null;
  const hint = isScript && isWaiting(it)
    ? el("p", { class: "details after", text: "Cuando lo apruebes, hago el video y te lo dejo aquí para que lo veas." })
    : null;

  const node = el("article", { class: "card", id: `item-${it.id}` },
    meta,
    el("h2", { text: it.title }),
    it.details ? el("p", { class: "details", text: it.details }) : null,
    (it.media || []).length ? media : null,
    body,
    caption,
    hint,
    el("div", { class: "decision" }));
  fillDecision(node, it);
  return node;
}

function fitClamp(textNode) {
  const more = textNode.parentElement.querySelector(".more");
  if (more) more.hidden = textNode.scrollHeight <= textNode.clientHeight + 2;
}

function fillDecision(node, it) {
  const box = node.querySelector(".decision");
  if (it.status === "published") {
    box.replaceChildren(el("div", { class: "answer done" }, el("p", { text: "📣 Ya está publicada." })));
    return;
  }
  if (it.status === "approved") {
    box.replaceChildren(el("div", { class: "answer ok" },
      el("p", { text: `✅ Lo aprobaste${it.decided_at ? " el " + shortDay(it.decided_at) : ""}. ¡Gracias!` }),
      el("p", { class: "next", text: it.kind === "script"
        ? "Ahora preparo el video o las imágenes y te los muestro aquí."
        : `Sale sola en tu Instagram${when(it.publish_at) ? " el " + when(it.publish_at) : ""}.` }),
      redo(node, it)));
    return;
  }
  if (it.status === "changes") {
    box.replaceChildren(el("div", { class: "answer asked" },
      el("p", { text: `✏️ Pediste un cambio${it.decided_at ? " el " + shortDay(it.decided_at) : ""}:` }),
      el("p", { class: "note", text: it.note || "" }),
      el("p", { class: "next", text: "Ana lo revisa y te envía una versión nueva aquí mismo." }),
      redo(node, it)));
    return;
  }
  const yes = el("button", { type: "button", class: "btn yes", text: "✓ Aprobar" });
  const change = el("button", { type: "button", class: "btn change", text: "✏️ Pedir un cambio", "aria-expanded": "false" });
  const buttons = el("div", { class: "buttons" }, yes, change);
  box.replaceChildren(buttons);
  if (it.kind !== "script") {
    box.append(el("p", { class: "next", text: "Si lo apruebas, sale solo en tu Instagram en la fecha de arriba." }));
  }
  yes.addEventListener("click", () => decide(node, it, "approve", "", [yes, change]));
  change.addEventListener("click", () => {
    if (box.querySelector(".ask")) return box.querySelector("textarea").focus();
    change.setAttribute("aria-expanded", "true");
    const fid = `ask-${it.id}`;
    const area = el("textarea", { id: fid, rows: "3", maxlength: "2000",
      placeholder: it.kind === "script"
        ? "Por ejemplo: cambiar una frase, o usar otra imagen para explicarlo."
        : "Por ejemplo: cambiar la última frase del texto, o que el video sea más corto." });
    const send = el("button", { type: "button", class: "btn send", text: "Enviar a Ana" });
    const cancel = el("button", { type: "button", class: "btn quiet", text: "Cancelar" });
    const ask = el("div", { class: "ask" },
      el("label", { for: fid, text: "¿Qué te gustaría cambiar?" }),
      el("p", { class: "hint", text: "Puedes escribir lo que quieras, con tus palabras." }),
      area,
      el("div", { class: "row" }, send, cancel));
    box.append(ask);
    area.focus();
    cancel.addEventListener("click", () => { ask.remove(); change.setAttribute("aria-expanded", "false"); change.focus(); });
    send.addEventListener("click", () => {
      const note = area.value.trim();
      if (!note) { toast("Escribe qué te gustaría cambiar.", true); area.focus(); return; }
      decide(node, it, "change", note, [yes, change, send, cancel]);
    });
  });
}

function redo(node, it) {
  return el("button", { type: "button", class: "redo", text: "Cambiar mi respuesta",
    onclick: (e) => decide(node, it, "undo", "", [e.currentTarget]) });
}

async function decide(node, it, decision, note, buttons) {
  buttons.forEach((b) => (b.disabled = true));
  const res = await api("decide", { id: it.id, version: it.version, decision, note });
  if (!res.ok) {
    buttons.forEach((b) => (b.disabled = false));
    if (res.stale) {
      toast("Ana te envió una versión nueva. Ya te la muestro.");
      setTimeout(load, 1500);
    } else {
      toast(res.error || "No se pudo guardar. Prueba otra vez.", true);
    }
    return;
  }
  Object.assign(it, res.item);
  fillDecision(node, it);
  counts();
  toast(decision === "approve" ? "✅ Listo, ¡gracias!"
    : decision === "change" ? "✏️ Listo, Ana ya tiene tu pedido."
    : "Listo, puedes responder otra vez.");
  const focusTarget = node.querySelector(".decision button");
  if (focusTarget) focusTarget.focus();
}

// file links expire after a few hours: fetch fresh ones when needed
let reloading = false;
function onMediaError() {
  if (reloading || Date.now() - state.loadedAt < 5000) return;
  reloading = true;
  load().finally(() => (reloading = false));
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && state.loadedAt && Date.now() - state.loadedAt > RELOAD_AFTER_MS) load();
});
window.addEventListener("hashchange", () => location.reload());
window.addEventListener("resize", () => {
  for (const c of document.querySelectorAll(".caption-text.clamp")) fitClamp(c);
});

document.getElementById("tabs").addEventListener("click", (e) => {
  const b = e.target.closest(".tab");
  if (!b || b.dataset.tab === state.tab) return;
  state.tab = b.dataset.tab;
  render();
});

load();
