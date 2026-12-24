import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSite, fetchSite, firstParagraph, slugify, splitSections } from '../js/data.mjs';

const blob = (path, size = 10) => ({ type: 'blob', path, size });
const site = (files, texts = {}, extra = {}) => buildSite({
  repo: { default_branch: 'main', stargazers_count: 3, forks_count: 0, license: { spdx_id: 'MIT' } },
  tree: files.map((f) => blob(f)),
  texts, commits: [], contributors: [], issues: [], release: null, sha: 'abc', ...extra,
});

test('a pushed folder with code is listed without any README', () => {
  const [project] = site(['New_Thing/train.py']).projects;
  assert.equal(project.title, 'New Thing');
  assert.equal(project.slug, 'new-thing');
  assert.equal(project.stack, 'Python');
});

test('a folder README supplies the title and description', () => {
  const [project] = site(['Vision/README.md'], { 'Vision/README.md': '# Tiny *ViT*\n\n![x](y.png)\n\nTrains a **small** model.\nOn a CPU.\n\nMore.' }).projects;
  assert.equal(project.title, 'Tiny ViT');
  assert.equal(project.description, 'Trains a small model. On a CPU.');
});

test('the root README table wins, sets the order, and unlisted folders follow', () => {
  const readme = '| Project | What you\'ll learn | Built with | Runs on |\n|:--|:--|:--|:--|\n| 🔎 **[Basic RAG](RAG/)** | Answer questions | Ollama | CPU |\n| [B](./B/README.md) | Bee | C | GPU |';
  const { projects } = site(['A/a.py', 'B/b.c', 'RAG/rag.py', 'README.md'], { 'README.md': readme });
  assert.deepEqual(projects.map((p) => p.title), ['Basic RAG', 'B', 'A']);
  assert.equal(projects[0].description, 'Answer questions');
  assert.equal(projects[0].stack, 'Ollama');
  assert.equal(projects[0].tag, 'CPU');
});

test('assets, hidden folders and data-only folders are not projects', () => {
  assert.equal(site(['assets/x.py', '.github/x.py', 'tokenizer/vocab.json', 'LICENSE']).projects.length, 0);
});

test('extra markdown becomes docs and slugs never collide', () => {
  const { pages } = site(['Results/a.py', 'README.md', 'docs/setup.md'], {
    'README.md': 'Intro\n\n## 📊 Results\n\nGood', 'docs/setup.md': '# Setup',
  });
  assert.deepEqual(pages.map((p) => p.slug), ['overview', 'results-2', 'results', 'docs-setup']);
});

test('headings inside code fences are not sections', () => {
  const { sections } = splitSections('a\n```bash\n## no\n```\n## Yes\ntext');
  assert.deepEqual(sections.map((s) => s.title), ['Yes']);
});

test('merge commits and bots are left out', () => {
  const commit = (message, parents) => ({ commit: { message, author: { name: 'A', date: 'd' } }, parents, html_url: 'u' });
  const result = site([], {}, {
    commits: [commit('Merge', [1, 2]), commit('Add x\n\nbody', [1])],
    contributors: [{ login: 'ci', type: 'Bot' }, { login: 'me', type: 'User' }],
  });
  assert.deepEqual(result.commits.map((c) => c.message), ['Add x']);
  assert.deepEqual(result.contributors.map((c) => c.login), ['me']);
});

test('text helpers', () => {
  assert.equal(slugify('⚡ Quick start'), 'quick-start');
  assert.equal(firstParagraph('# T\n\n```\ncode\n```\n'), '');
});

test('optional GitHub failures do not break the site, required ones do', async () => {
  const fake = (failing) => async (url) => {
    if (failing.test(url)) return new Response('', { status: 403 });
    if (url.includes('/git/trees/')) return Response.json({ tree: [blob('A/a.py')] });
    if (url.includes('/commits')) return Response.json([{ sha: 's', commit: { message: 'm' }, html_url: 'u' }]);
    if (/PROJECT_PROMETHEUS$/.test(url)) return Response.json({ default_branch: 'main' });
    return Response.json([]);
  };
  const result = await fetchSite({ fetch: fake(/contributors|issues|releases/) });
  assert.equal(result.projects.length, 1);
  assert.equal(result.contributors, null);
  await assert.rejects(fetchSite({ fetch: fake(/trees/) }), /403/);
});
