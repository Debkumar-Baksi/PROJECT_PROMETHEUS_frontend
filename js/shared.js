import { SCHEMA, fetchSite } from "./data.mjs";

const CACHE_KEY = "prometheus-site";
const FRESH_FOR = 60_000;

export const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function timeAgo(date) {
  const seconds = (new Date(date) - Date.now()) / 1000;
  const units = [
    ["year", 31536000],
    ["month", 2592000],
    ["week", 604800],
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
  ];
  const [unit, size] = units.find(([, s]) => Math.abs(seconds) >= s) ?? [
    "minute",
    60,
  ];
  return new Intl.RelativeTimeFormat("en", { numeric: "auto" }).format(
    Math.round(seconds / size),
    unit,
  );
}

const fetchJson = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} for ${url}`);
  const site = await response.json();
  if (site.schema !== SCHEMA) throw new Error(`Unexpected data from ${url}`);
  return site;
};

function readCache() {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY));
    return cached?.site?.schema === SCHEMA ? cached : null;
  } catch {
    return null;
  }
}

function writeCache(site) {
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ savedAt: Date.now(), site }),
    );
  } catch {
    /* private mode or full */
  }
}

const fingerprint = (site) => JSON.stringify({ ...site, generatedAt: null });

// Calls render straight away with the last known data, then again only if
// something changed. Sources: our API, GitHub directly, the saved snapshot.
export async function loadSite(render) {
  const cached = readCache();
  if (cached) {
    render(cached.site);
    if (Date.now() - cached.savedAt < FRESH_FOR) return;
  }
  const sources = [() => fetchJson("/api/site"), () => fetchSite()];
  if (!cached) sources.push(() => fetchJson("/data/snapshot.json"));
  for (const [index, source] of sources.entries()) {
    try {
      const site = await source();
      if (index < 2) writeCache(site);
      if (!cached || fingerprint(site) !== fingerprint(cached.site))
        render(site);
      return;
    } catch (error) {
      console.warn("Trying the next data source:", error.message);
    }
  }
  if (!cached) throw new Error("No data source is available");
}

export function initNav() {
  const nav = document.querySelector(".site-nav");
  const toggle = nav.querySelector(".nav-toggle");
  const setOpen = (open) => {
    nav.classList.toggle("open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.textContent = open ? "Close" : "Menu";
  };
  toggle.addEventListener("click", () =>
    setOpen(!nav.classList.contains("open")),
  );
  nav.querySelector(".nav-links").addEventListener("click", (event) => {
    if (event.target.closest("a")) setOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && nav.classList.contains("open")) {
      setOpen(false);
      toggle.focus();
    }
  });
}

export function renderRelease(site) {
  if (!site.release) return;
  const badge = document.querySelector("[data-release]");
  badge.textContent = site.release.tag;
  badge.href = site.release.url;
}
