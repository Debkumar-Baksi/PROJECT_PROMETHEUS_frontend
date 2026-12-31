import { REPO_URL } from "./data.mjs";
import {
  escapeHtml,
  initNav,
  loadSite,
  renderRelease,
  timeAgo,
} from "./shared.js";

const $ = (selector) => document.querySelector(selector);
let projects = [];

function renderProjects() {
  const query = $("#repoSearch").value.trim().toLowerCase();
  const matches = projects
    .map((project, index) => ({ ...project, index }))
    .filter((p) =>
      `${p.title} ${p.folder} ${p.description} ${p.stack} ${p.tag}`
        .toLowerCase()
        .includes(query),
    );
  $("#repoCount").textContent =
    `${matches.length} ${matches.length === 1 ? "project" : "projects"}`;
  $("#repoList").innerHTML =
    matches
      .map(
        (p) => `
    <div class="ecosystem-item">
      <span class="eco-index">${String(p.index + 1).padStart(3, "0")}</span>
      <div>
        <h3 class="eco-name"><a href="/docs/?page=${encodeURIComponent(p.slug)}">${escapeHtml(p.title)}</a></h3>
        <div class="eco-desc">${escapeHtml(p.description)}</div>
      </div>
      <span class="eco-lang">${escapeHtml(p.stack)}</span>
      <span class="eco-status">${escapeHtml(p.tag)}</span>
    </div>`,
      )
      .join("") || '<p class="eco-empty">Nothing matches that search.</p>';
}

function renderStats({ repo, contributors }) {
  $("#statStars").textContent = repo.stars.toLocaleString("en");
  $("#statProjects").textContent = projects.length;
  $("#statLicense").textContent = repo.license;
  if (contributors) {
    $("#statContributors").textContent = contributors.length;
    $("#statContributorsLabel").textContent =
      contributors.length === 1 ? "Contributor" : "Contributors";
  }
  $("#terminalProjects").textContent = projects.length;
}

function renderTicker() {
  const words = [
    ...new Set(
      projects
        .flatMap((p) => [p.title, ...p.stack.split(/\s*[·,]\s*/)])
        .filter(Boolean),
    ),
  ];
  if (!words.length) return;
  // Repeat short lists so one half always covers a wide screen.
  const half = Array(Math.max(1, Math.ceil(12 / words.length)))
    .fill(words)
    .flat();
  const items = half
    .map(
      (word) =>
        `<span class="ticker-item">${escapeHtml(word)} <span class="ticker-dot"></span></span>`,
    )
    .join("");
  const track = $(".ticker-track");
  track.innerHTML = items + items;
  track.style.animationDuration = `${half.length * 3}s`;
}

function renderCommunity({ contributors, commits, issues }) {
  if (contributors) {
    $("#contributorList").innerHTML = contributors
      .slice(0, 12)
      .map(
        (c) => `
      <li><a class="live-row" href="${escapeHtml(c.url)}" target="_blank" rel="noopener">
        <img class="live-avatar" src="${escapeHtml(c.avatar)}" alt="" width="32" height="32" loading="lazy">
        <span><span class="live-title">${escapeHtml(c.login)}</span>
        <span class="live-meta">${c.commits} ${c.commits === 1 ? "commit" : "commits"}</span></span>
      </a></li>`,
      )
      .join("");
  }
  $("#commitList").innerHTML = commits
    .slice(0, 5)
    .map(
      (c) => `
    <li><a class="live-row" href="${escapeHtml(c.url)}" target="_blank" rel="noopener">
      <span><span class="live-title">${escapeHtml(c.message)}</span>
      <span class="live-meta">${escapeHtml(c.author)} · ${timeAgo(c.date)}</span></span>
    </a></li>`,
    )
    .join("");
  if (issues) {
    $("#issueList").innerHTML =
      issues
        .slice(0, 5)
        .map(
          (i) => `
      <li><a class="live-row" href="${escapeHtml(i.url)}" target="_blank" rel="noopener">
        <span><span class="live-title">${escapeHtml(i.title)}</span>
        <span class="live-meta">${i.pull ? "Pull request" : "Issue"} #${i.number} · ${timeAgo(i.date)}</span></span>
      </a></li>`,
        )
        .join("") ||
      `
      <li><a class="live-row" href="${REPO_URL}/issues/new" target="_blank" rel="noopener">
        <span><span class="live-title">Nothing open right now</span>
        <span class="live-meta">Be the first to suggest something</span></span>
      </a></li>`;
  }
}

let firstRender = true;
function render(site) {
  projects = site.projects;
  renderProjects();
  renderStats(site);
  renderTicker();
  renderCommunity(site);
  renderRelease(site);
  // The list grows once loaded, so land on the requested section again.
  if (firstRender && location.hash.length > 1) {
    document
      .getElementById(location.hash.slice(1))
      ?.scrollIntoView({ behavior: "instant" });
  }
  firstRender = false;
}

const revealObserver = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("visible");
      revealObserver.unobserve(entry.target);
    }
  },
  { rootMargin: "0px 0px -80px 0px" },
);
document
  .querySelectorAll(".reveal")
  .forEach((element) => revealObserver.observe(element));

initNav();
$("#repoSearch").addEventListener("input", renderProjects);
loadSite(render).catch((error) => {
  console.error(error);
  $("#repoList").innerHTML =
    `<p class="eco-empty">Projects can't be loaded right now. <a href="${REPO_URL}">Browse them on GitHub</a>.</p>`;
});
