import {
  OWNER,
  REPO,
  REPO_URL,
  cleanText,
  rawUrl,
  slugify,
  sourceUrl,
} from "./data.mjs";
import { escapeHtml, initNav, loadSite, renderRelease } from "./shared.js";
import { marked } from "./vendor/marked.js";
import DOMPurify from "./vendor/purify.js";

const $ = (selector) => document.querySelector(selector);
const content = $("#docContent");
const search = $("#docSearch");
let site;
let shownSlug;

const pageUrl = (slug, hash = "") =>
  `/docs/${slug === "overview" ? "" : `?page=${encodeURIComponent(slug)}`}${hash}`;
const currentSlug = () =>
  new URLSearchParams(location.search).get("page") || "overview";
const pageLink = (page, className = "sidebar-link") =>
  `<a class="${className}" href="${pageUrl(page.slug)}">${escapeHtml(page.title)}</a>`;

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

/* ── Markdown ── */

// Points a README's relative link at the matching docs page, or at GitHub.
function resolveLink(href, page) {
  if (href.startsWith("#")) {
    const id = href.replace(/^#-*/, "");
    const target =
      page.path === site.pages[0].path &&
      site.pages.find((p) => p.group === "Guide" && p.slug === id);
    return target ? pageUrl(target.slug) : `#${id}`;
  }
  if (/^[a-z][a-z\d+.-]*:|^\/\//i.test(href)) return href;
  const resolved = new URL(href, `https://repo.invalid/${page.path}`);
  let path = resolved.pathname.slice(1);
  try {
    path = decodeURIComponent(path);
  } catch {
    /* keep encoded */
  }
  const bare = path.replace(/\/$/, "");
  const target =
    site.pages.find((p) => p.path === path && p.path !== site.pages[0].path) ??
    site.projects.find((p) => p.folder === bare);
  if (target) return pageUrl(target.slug, resolved.hash);
  if (bare === "" || path === site.pages[0].path) return pageUrl("overview");
  const isFolder = path.endsWith("/") || !/\.[^/]+$|(^|\/)LICENSE$/i.test(path);
  return sourceUrl(isFolder ? `${bare}/` : path, site.repo.branch);
}

// Draws a simple "A --> B --> C" Mermaid chart as numbered steps.
function flowSteps(source) {
  const label = (text) => cleanText(text.replace(/^["']|["']$/g, ""));
  const labels = new Map();
  const steps = [];
  for (const line of source
    .trim()
    .split("\n")
    .slice(1)
    .map((l) => l.trim())
    .filter(Boolean)) {
    const nodes = line
      .split(/\s*-->\s*/)
      .map((node) => /^(\w+)(?:[[({]+(.+?)[\])}]+)?$/.exec(node));
    if (nodes.length < 2 || nodes.some((n) => !n)) return null;
    for (const [, id, text] of nodes) if (text) labels.set(id, label(text));
    for (const [index, [, id]] of nodes.entries()) {
      if (index === 0 && steps.length === 0) steps.push(id);
      else if (index === 0 ? steps.at(-1) !== id : steps.includes(id))
        return null;
      else if (index > 0) steps.push(id);
    }
  }
  if (!steps.length) return null;
  const list = document.createElement("ol");
  list.className = "doc-path";
  list.innerHTML = steps
    .map((id, index) => {
      const text = labels.get(id) ?? id;
      const project = site.projects.find(
        (p) => slugify(p.title) === slugify(text),
      );
      return `<li><span>${String(index + 1).padStart(2, "0")}</span>${
        project
          ? `<a href="${pageUrl(project.slug)}">${escapeHtml(text)}</a>`
          : escapeHtml(text)
      }</li>`;
    })
    .join("");
  return list;
}

function renderMarkdown(markdown, page) {
  const body = document.createElement("div");
  body.className = "doc-body";
  body.append(
    DOMPurify.sanitize(marked.parse(markdown), {
      RETURN_DOM_FRAGMENT: true,
      USE_PROFILES: { html: true },
      FORBID_TAGS: ["style", "form", "button", "textarea", "select"],
      FORBID_ATTR: ["style", "id", "name"],
    }),
  );

  // The page shows its own title.
  const title = body.querySelector("h1");
  if (title && title === body.firstElementChild) title.remove();

  body.querySelectorAll("img").forEach((img) => {
    const src = img.getAttribute("src") ?? "";
    if (src.includes("img.shields.io")) {
      (img.closest("a") ?? img).remove();
      return;
    }
    if (!/^(https?:|data:|\/\/)/i.test(src)) {
      let path = new URL(
        src,
        `https://repo.invalid/${page.path}`,
      ).pathname.slice(1);
      try {
        path = decodeURIComponent(path);
      } catch {
        /* keep encoded */
      }
      img.src = rawUrl(path, site.repo.sha);
    }
    img.loading = "lazy";
  });
  body
    .querySelectorAll("a[href]")
    .forEach((link) =>
      link.setAttribute("href", resolveLink(link.getAttribute("href"), page)),
    );

  const ids = new Set();
  body.querySelectorAll("h1, h2, h3, h4, h5, h6").forEach((heading) => {
    heading.textContent = cleanText(heading.textContent);
    const base = slugify(heading.textContent);
    let id = base;
    for (let n = 1; ids.has(id); n += 1) id = `${base}-${n}`;
    ids.add(id);
    heading.id = id;
  });
  body.querySelectorAll("summary, td, th").forEach((cell) => {
    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    while (walker.nextNode())
      walker.currentNode.data = walker.currentNode.data.replace(
        /\p{Extended_Pictographic}\uFE0F?\s*/gu,
        "",
      );
  });
  body.querySelectorAll("table").forEach((table) => {
    const wrap = document.createElement("div");
    wrap.className = "doc-table-wrap";
    table.replaceWith(wrap);
    wrap.append(table);
  });
  body.querySelectorAll("blockquote").forEach((quote) => {
    const first = quote.querySelector("p");
    const kind = /^\s*\[!(\w+)\]\s*/.exec(first?.textContent ?? "");
    if (!kind) return;
    first.firstChild.data = first.firstChild.data.replace(
      /^\s*\[!\w+\]\s*/,
      "",
    );
    const label = document.createElement("strong");
    label.className = "doc-callout-label";
    label.textContent = kind[1];
    quote.prepend(label);
  });
  body.querySelectorAll("pre").forEach((pre) => {
    const steps =
      pre.querySelector("code.language-mermaid") && flowSteps(pre.textContent);
    if (steps) {
      pre.replaceWith(steps);
      return;
    }
    const wrap = document.createElement("div");
    wrap.className = "doc-code-wrap";
    pre.replaceWith(wrap);
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "doc-copy";
    copy.textContent = "Copy";
    pre.tabIndex = 0;
    wrap.append(pre, copy);
  });
  return body;
}

/* ── Page parts ── */

// A project without a README borrows its steps from the root README.
function borrowedQuickStart(project) {
  const rootPath = site.pages[0].path;
  for (const page of site.pages.filter((p) => p.path === rootPath)) {
    for (const [, summary, steps] of page.markdown.matchAll(
      /<details>\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/gi,
    )) {
      if (slugify(summary) === slugify(project.title))
        return steps.replace(/^\s*<br>\s*/i, "");
    }
  }
  return "";
}

function projectDetails(project) {
  const notebooks = project.files.filter(({ path }) => path.endsWith(".ipynb"));
  const facts = [
    ["Built with", project.stack],
    ["Runs on", project.hardware],
  ].filter(([, value]) => value);
  return `
    <dl class="doc-facts">${facts.map(([name, value]) => `<div><dt>${name}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl>
    <div class="doc-actions">
      <a class="doc-nav-btn" href="${sourceUrl(`${project.folder}/`, site.repo.branch)}">View source ↗</a>
      ${notebooks
        .slice(0, 1)
        .map(
          ({ path }) =>
            `<a class="doc-nav-btn" href="https://colab.research.google.com/github/${OWNER}/${REPO}/blob/${encodeURIComponent(site.repo.branch)}/${path.split("/").map(encodeURIComponent).join("/")}">Open in Colab ↗</a>`,
        )
        .join("")}
    </div>`;
}

function filesTable(project) {
  const shown = project.files.slice(0, 40);
  const more = project.files.length - shown.length;
  return `
    <h2 id="project-files">Files in this project</h2>
    <div class="doc-table-wrap"><table><thead><tr><th>File</th><th>Size</th></tr></thead><tbody>
    ${shown.map(({ path, size }) => `<tr><td><a href="${sourceUrl(path, site.repo.branch)}">${escapeHtml(path.slice(project.folder.length + 1))}</a></td><td>${formatSize(size)}</td></tr>`).join("")}
    </tbody></table></div>
    ${more > 0 ? `<p><a href="${sourceUrl(`${project.folder}/`, site.repo.branch)}">${more} more on GitHub</a></p>` : ""}`;
}

function renderSidebar() {
  const query = search.value.trim().toLowerCase();
  const slug = currentSlug();
  const matches = site.pages.filter((p) =>
    `${p.title}\n${p.markdown}`.toLowerCase().includes(query),
  );
  const groups = [...new Set(matches.map((p) => p.group))];
  $("#docLinks").innerHTML =
    groups
      .map(
        (group) => `
    <div class="sidebar-section-title">${group}</div>
    ${matches
      .filter((p) => p.group === group)
      .map((page) => pageLink(page))
      .join("")}`,
      )
      .join("") || '<p class="sidebar-empty">No pages match.</p>';
  const active = $(`#docLinks a[href="${pageUrl(slug)}"]`);
  if (!active) return;
  active.classList.add("active");
  active.setAttribute("aria-current", "page");
  const headings = [...content.querySelectorAll(".doc-body h2")];
  if (!query && headings.length > 1) {
    active.insertAdjacentHTML(
      "afterend",
      `<div class="sidebar-toc">${headings
        .map(
          (h) =>
            `<a href="#${escapeHtml(h.id)}">${escapeHtml(h.textContent)}</a>`,
        )
        .join("")}</div>`,
    );
  }
}

function renderPage() {
  shownSlug = currentSlug();
  const index = site.pages.findIndex((p) => p.slug === currentSlug());
  const page = site.pages[index];
  if (!page) {
    document.title = "Page not found — Project Prometheus Docs";
    content.innerHTML = `<h1 class="doc-title">Page not found</h1>
      <p class="doc-intro">This page may have been renamed or removed from the repository.</p>
      <a class="doc-nav-btn" href="${pageUrl("overview")}">Back to overview</a>`;
    renderSidebar();
    return;
  }
  const project = site.projects.find((p) => p.slug === page.project);
  const previous = site.pages[index - 1];
  const next = site.pages[index + 1];
  document.title = `${page.title} — Project Prometheus Docs`;

  content.innerHTML = `
    <div class="doc-breadcrumb">Docs <span>/</span> ${escapeHtml(page.group)}</div>
    <h1 class="doc-title">${escapeHtml(page.title)}</h1>
    ${project ? `<p class="doc-intro">${escapeHtml(project.description)}</p>${projectDetails(project)}` : ""}`;

  const markdown = page.markdown || (project && borrowedQuickStart(project));
  const body = renderMarkdown(markdown || "", page);
  if (!page.markdown && markdown)
    body.insertAdjacentHTML(
      "afterbegin",
      '<h2 id="quick-start">Quick start</h2>',
    );
  if (page.slug === "overview") {
    body.insertAdjacentHTML(
      "beforeend",
      `<h2 id="projects">Projects</h2><ol class="doc-path">${site.projects
        .map(
          (p, i) => `
      <li><span>${String(i + 1).padStart(2, "0")}</span><a href="${pageUrl(p.slug)}">${escapeHtml(p.title)}</a></li>`,
        )
        .join("")}</ol>`,
    );
  }
  if (project) body.insertAdjacentHTML("beforeend", filesTable(project));
  content.append(body);

  content.insertAdjacentHTML(
    "beforeend",
    `
    ${page.path && !page.path.endsWith("/") ? `<a class="doc-edit" href="${sourceUrl(page.path, site.repo.branch).replace("/blob/", "/edit/")}">Edit this page on GitHub ↗</a>` : ""}
    <div class="doc-nav-footer">
      ${previous ? pageLink({ ...previous, title: `← ${previous.title}` }, "doc-nav-btn") : "<span></span>"}
      ${next ? pageLink({ ...next, title: `${next.title} →` }, "doc-nav-btn") : ""}
    </div>`,
  );
  content.querySelectorAll('a[href^="http"]').forEach((link) => {
    link.target = "_blank";
    link.rel = "noopener";
  });
  renderSidebar();
}

function scrollToHash(fallbackToTop) {
  const id = decodeURIComponent(location.hash.slice(1));
  const target = id && document.getElementById(id);
  if (target) target.scrollIntoView({ behavior: "instant" });
  else if (fallbackToTop) window.scrollTo({ top: 0, behavior: "instant" });
}

/* ── Events ── */

document.addEventListener("click", async (event) => {
  const copy = event.target.closest(".doc-copy");
  if (copy) {
    try {
      await navigator.clipboard.writeText(
        copy.previousElementSibling.textContent.trimEnd(),
      );
      copy.textContent = "Copied";
    } catch {
      copy.textContent = "Failed";
    }
    setTimeout(() => {
      copy.textContent = "Copy";
    }, 1500);
    return;
  }
  const link = event.target.closest('a[href^="/docs/"]');
  if (
    !link ||
    !site ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  event.preventDefault();
  history.pushState(null, "", link.href);
  $("#docMenu").open = isWide.matches;
  renderPage();
  scrollToHash(true);
  content.focus({ preventScroll: true });
});

window.addEventListener("popstate", () => {
  if (!site || shownSlug === currentSlug()) return;
  renderPage();
  scrollToHash(false);
});

search.addEventListener("input", () => site && renderSidebar());
search.addEventListener("keydown", (event) => {
  if (event.key === "Enter") $("#docLinks .sidebar-link")?.click();
});
document.addEventListener("keydown", (event) => {
  if (
    event.key !== "/" ||
    event.ctrlKey ||
    event.metaKey ||
    event.target.matches("input, textarea")
  )
    return;
  event.preventDefault();
  $("#docMenu").open = true;
  search.focus();
});

// The page list is always open on desktop and collapsible on phones.
const isWide = matchMedia("(min-width: 901px)");
const syncMenu = () => {
  $("#docMenu").open = isWide.matches;
};
isWide.addEventListener("change", syncMenu);
syncMenu();

initNav();
loadSite((data) => {
  const first = !site;
  site = data;
  renderRelease(data);
  renderPage();
  if (first) scrollToHash(false);
}).catch((error) => {
  console.error(error);
  content.innerHTML = `<h1 class="doc-title">Docs can't be loaded right now</h1>
    <p class="doc-intro">You can still <a href="${REPO_URL}#readme">read them on GitHub</a>.</p>`;
});
