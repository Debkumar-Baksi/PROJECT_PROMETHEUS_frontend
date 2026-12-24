// Turns the PROJECT_PROMETHEUS repository into everything the site displays.
// No browser or Node specifics: used by api/site.mjs, by the browser as a
// fallback, and by scripts/snapshot.mjs.

export const OWNER = 'Debkumar-Baksi';
export const REPO = 'PROJECT_PROMETHEUS';
export const REPO_URL = `https://github.com/${OWNER}/${REPO}`;
export const SCHEMA = 1; // bump when the payload shape changes

// Top-level folders that are never projects.
const IGNORED = new Set(['assets', 'docs', 'images', 'img', 'scripts', 'tests', 'node_modules']);
const MAX_PAGES = 150;

const LANGUAGES = {
  py: 'Python', ipynb: 'Jupyter', js: 'JavaScript', mjs: 'JavaScript', ts: 'TypeScript',
  tsx: 'TypeScript', jsx: 'JavaScript', c: 'C', h: 'C', cpp: 'C++', cc: 'C++', cu: 'CUDA',
  rs: 'Rust', go: 'Go', java: 'Java', kt: 'Kotlin', swift: 'Swift', jl: 'Julia', r: 'R',
  sh: 'Shell', sql: 'SQL', html: 'HTML', css: 'CSS', rb: 'Ruby', cs: 'C#', lua: 'Lua',
};

const EMOJI = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F\u200D]/gu;

export const cleanText = (text) => text
  .replace(EMOJI, '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/[*`]/g, '')
  .replace(/\s+/g, ' ')
  .trim();

export const slugify = (text) => cleanText(text)
  .toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, '-')
  .replace(/^-+|-+$/g, '') || 'page';

const humanize = (name) => name.replace(/\.md$/i, '').replace(/[_-]+/g, ' ').trim();
const extension = (path) => (/\.([^./]+)$/.exec(path)?.[1] ?? '').toLowerCase();
const encodePath = (path) => path.split('/').map(encodeURIComponent).join('/');

// Walks markdown lines, flagging those inside fenced code blocks.
function* linesOf(markdown) {
  let fence = null;
  for (const line of markdown.split(/\r?\n/)) {
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    const inCode = fence !== null || Boolean(mark);
    if (mark) {
      if (!fence) fence = mark;
      else if (mark[0] === fence[0] && mark.length >= fence.length) fence = null;
    }
    yield { line, inCode };
  }
}

// Splits a README into its intro and its "## " sections.
export function splitSections(markdown) {
  const intro = [];
  const sections = [];
  for (const { line, inCode } of linesOf(markdown)) {
    const heading = !inCode && /^##\s+(.+?)\s*#*$/.exec(line);
    if (heading) sections.push({ title: cleanText(heading[1]), lines: [] });
    else (sections.at(-1)?.lines ?? intro).push(line);
  }
  return {
    intro: intro.join('\n').trim(),
    sections: sections.map(({ title, lines }) => ({ title, markdown: lines.join('\n').trim() })),
  };
}

export function firstHeading(markdown) {
  for (const { line, inCode } of linesOf(markdown)) {
    const heading = !inCode && /^#\s+(.+?)\s*#*$/.exec(line);
    if (heading) return cleanText(heading[1]);
  }
  return null;
}

export function firstParagraph(markdown) {
  const paragraph = [];
  for (const { line, inCode } of linesOf(markdown)) {
    const skip = inCode || /^\s*($|#|<|>|\||!\[|\[!|[-*+]\s|\d+\.\s|---|===)/.test(line);
    if (!skip) paragraph.push(line);
    else if (paragraph.length) break;
  }
  return cleanText(paragraph.join(' '));
}

// Reads project details from any README table whose first column links to a folder.
export function parseProjectTable(markdown, folders) {
  const found = new Map();
  let headers = null;
  for (const { line, inCode } of linesOf(markdown)) {
    if (inCode || !line.trim().startsWith('|')) { headers = null; continue; }
    const cells = line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim());
    if (!headers) { headers = cells.map((c) => cleanText(c).toLowerCase()); continue; }
    const link = /\[([^\]]+)\]\(([^)\s]+)\)/.exec(cells[0]);
    if (!link) continue;
    let target = link[2].replace(/^\.?\//, '').replace(/\/(README\.md)?$/i, '');
    try { target = decodeURIComponent(target); } catch { /* keep as written */ }
    if (!folders.includes(target) || found.has(target)) continue;
    const column = (pattern) => {
      const index = headers.findIndex((h, i) => i > 0 && pattern.test(h));
      return index > 0 ? cleanText(cells[index] ?? '') : '';
    };
    found.set(target, {
      title: cleanText(link[1]),
      description: column(/learn|desc|what|about/),
      stack: column(/built|stack|tech|lang/),
      hardware: column(/runs|hardware/),
      status: column(/status/),
    });
  }
  return found;
}

export function buildSite({ repo, tree, texts, commits, contributors, issues, release, sha }) {
  const blobs = tree.filter((item) => item.type === 'blob');
  const byFolder = new Map();
  for (const { path, size } of blobs) {
    const slash = path.indexOf('/');
    if (slash < 0) continue;
    const folder = path.slice(0, slash);
    if (folder.startsWith('.') || IGNORED.has(folder.toLowerCase())) continue;
    if (!byFolder.has(folder)) byFolder.set(folder, []);
    byFolder.get(folder).push({ path, size: size ?? 0 });
  }

  const readmeOf = (folder) => byFolder.get(folder)
    .find(({ path }) => path.toLowerCase() === `${folder}/readme.md`.toLowerCase())?.path;

  // A folder is a project when it has a README or source code.
  const folders = [...byFolder.keys()].filter((folder) => readmeOf(folder)
    || byFolder.get(folder).some(({ path }) => LANGUAGES[extension(path)]));

  const rootReadmePath = blobs.find(({ path }) => /^readme\.md$/i.test(path))?.path;
  const rootReadme = texts[rootReadmePath] ?? '';
  const table = parseProjectTable(rootReadme, folders);
  const order = [...table.keys(), ...folders.filter((f) => !table.has(f)).sort()];

  const usedSlugs = new Set(['overview']);
  const uniqueSlug = (text) => {
    const base = slugify(text);
    let slug = base;
    for (let n = 2; usedSlugs.has(slug); n += 1) slug = `${base}-${n}`;
    usedSlugs.add(slug);
    return slug;
  };

  // Projects claim their slugs first so their URLs stay stable.
  const projects = order.map((folder) => {
    const listed = table.get(folder) ?? {};
    const files = byFolder.get(folder);
    const readmePath = readmeOf(folder);
    const readme = texts[readmePath] ?? '';
    const languages = [...new Set(files.map(({ path }) => LANGUAGES[extension(path)]).filter(Boolean))];
    return {
      slug: uniqueSlug(folder),
      folder,
      title: listed.title || firstHeading(readme) || humanize(folder),
      description: listed.description || firstParagraph(readme)
        || `${files.length} ${files.length === 1 ? 'file' : 'files'} in ${folder}`,
      stack: listed.stack || languages.slice(0, 2).join(' · '),
      tag: listed.status || listed.hardware || 'Open source',
      hardware: listed.hardware || '',
      readmePath: readmePath ?? null,
      files,
    };
  });

  const { intro, sections } = splitSections(rootReadme);
  const pages = [{
    slug: 'overview',
    title: 'Overview',
    group: 'Guide',
    path: rootReadmePath ?? '',
    // The centered banner and badges are GitHub decoration.
    markdown: intro.replace(/<div align="center">[\s\S]*?<\/div>/gi, '').replace(/^\s*-{3,}\s*$/gm, '').trim(),
  }];
  for (const section of sections) {
    pages.push({ slug: uniqueSlug(section.title), title: section.title, group: 'Guide', path: rootReadmePath, markdown: section.markdown });
  }
  for (const project of projects) {
    pages.push({
      slug: project.slug,
      title: project.title,
      group: 'Projects',
      path: project.readmePath ?? `${project.folder}/`,
      project: project.slug,
      markdown: texts[project.readmePath] ?? '',
    });
  }
  // Every other markdown file becomes a page too.
  const covered = new Set([rootReadmePath, ...projects.map((p) => p.readmePath)]);
  for (const path of Object.keys(texts).sort()) {
    if (covered.has(path)) continue;
    const title = firstHeading(texts[path]) || humanize(path.split('/').at(-1));
    pages.push({ slug: uniqueSlug(path.replace(/\.md$/i, '')), title, group: 'More', path, markdown: texts[path] });
  }

  return {
    schema: SCHEMA,
    generatedAt: new Date().toISOString(),
    repo: {
      sha,
      branch: repo.default_branch,
      stars: repo.stargazers_count,
      forks: repo.forks_count,
      license: repo.license?.spdx_id && repo.license.spdx_id !== 'NOASSERTION' ? repo.license.spdx_id : 'Open',
    },
    release: release ? { tag: release.tag_name, url: release.html_url } : null,
    projects,
    pages,
    contributors: contributors && contributors
      .filter((c) => c.type !== 'Bot')
      .map((c) => ({ login: c.login, avatar: c.avatar_url, url: c.html_url, commits: c.contributions })),
    commits: commits
      .filter((c) => (c.parents?.length ?? 0) < 2)
      .slice(0, 6)
      .map((c) => ({
        message: c.commit.message.split('\n')[0],
        author: c.author?.login ?? c.commit.author?.name ?? 'Unknown',
        date: c.commit.committer?.date ?? c.commit.author?.date,
        url: c.html_url,
      })),
    issues: issues && issues.slice(0, 6).map((i) => ({
      number: i.number, title: i.title, url: i.html_url, pull: Boolean(i.pull_request), date: i.created_at,
    })),
  };
}

export async function fetchSite({ token, fetch: get = fetch } = {}) {
  const base = `https://api.github.com/repos/${OWNER}/${REPO}`;
  const api = async (path) => {
    const response = await get(base + path, {
      headers: {
        Accept: 'application/vnd.github+json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`GitHub ${response.status} for ${path || '/'}`);
    return response.status === 204 ? [] : response.json();
  };
  // Secondary data: the site still works when one of these is unavailable.
  const optional = (path) => api(path).catch(() => null);

  const [repo, commits, contributors, issues, releases] = await Promise.all([
    api(''),
    api('/commits?per_page=20'),
    optional('/contributors?per_page=60'),
    optional('/issues?state=open&per_page=20'),
    optional('/releases?per_page=1'),
  ]);
  const { sha } = commits[0];
  const { tree } = await api(`/git/trees/${sha}?recursive=1`);

  const markdownPaths = tree
    .filter(({ type, path, size }) => type === 'blob' && /\.md$/i.test(path) && size < 300_000
      && !/(^|\/)(\.|node_modules\/)/.test(path))
    .map(({ path }) => path)
    .sort((a, b) => a.split('/').length - b.split('/').length)
    .slice(0, MAX_PAGES);
  // Raw files don't count against the API rate limit. Pinning the commit keeps
  // the text in step with the file list.
  const texts = Object.fromEntries(await Promise.all(markdownPaths.map(async (path) => {
    const response = await get(`https://raw.githubusercontent.com/${OWNER}/${REPO}/${sha}/${encodePath(path)}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`GitHub ${response.status} for ${path}`);
    return [path, await response.text()];
  })));

  return buildSite({ repo, tree, texts, commits, contributors, issues, release: releases?.[0], sha });
}

export const sourceUrl = (path, branch = 'main') =>
  `${REPO_URL}/${path.endsWith('/') ? 'tree' : 'blob'}/${branch}/${encodePath(path.replace(/\/$/, ''))}`;
export const rawUrl = (path, sha) =>
  `https://raw.githubusercontent.com/${OWNER}/${REPO}/${sha}/${encodePath(path)}`;
