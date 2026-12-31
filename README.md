# Project Prometheus website

The site for [PROJECT_PROMETHEUS](https://github.com/Debkumar-Baksi/PROJECT_PROMETHEUS). It has no build step and no project list to maintain: everything is read from that repository.

## What updates by itself

| Push this to PROJECT_PROMETHEUS | The site shows |
|:--|:--|
| A top-level folder with code or a `README.md` | A new project and its docs page |
| A row in the root README's project table | That project's title, description, stack, hardware and position |
| A `##` section in the root README | A page in the docs guide |
| Any other `.md` file, such as `docs/setup.md` | A docs page under "More" |
| Commits, issues, contributors, stars, releases | The community section, stats and version badge |

Changes appear within about 10 minutes, with no redeploy. Folders named `assets`, `docs`, `images`, `img`, `scripts` or `tests` are not listed as projects.

## How it works

`api/site.mjs` is a Vercel function that reads GitHub and is cached by Vercel's CDN. If it fails, the browser asks GitHub directly, and then falls back to `data/snapshot.json`.

Optional: add a `GITHUB_TOKEN` environment variable in Vercel (a fine-grained token with read-only access to public repositories). It raises GitHub's rate limit and cuts the delay to about 1 minute.

## Development

```bash
python -m http.server 8000    # then open http://localhost:8000
node --test tests/            # needs Node 20 or newer
node scripts/snapshot.mjs     # refresh the offline copy
```

`js/vendor` holds [marked](https://github.com/markedjs/marked) (MIT) and [DOMPurify](https://github.com/cure53/DOMPurify) (Apache 2.0 or MPL 2.0).

Read more in [docs/GUIDE.md](docs/GUIDE.md).
