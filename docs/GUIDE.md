# Guide

## How the code works

The frontend acts as a dynamic viewer for the `PROJECT_PROMETHEUS` repository. It operates without a static build step by fetching repository content directly at runtime or via an API function, caching responses locally, and rendering Markdown documents and ecosystem projects dynamically.

## Main modules and functions

- **`api/site.mjs`**: A Vercel serverless function that reads repository data from GitHub and utilizes Vercel's CDN for caching.
- **`js/data.mjs`**: Handles data fetching configurations, schema validations, URLs, and string utilities like slugification.
- **`js/docs.js`**: Controls the documentation hub interface, including sidebar generation, live searching, custom Markdown rendering via `marked` and `DOMPurify`, Mermaid flow-to-step parsing, and code-copy actions.
- **`js/main.js`**: Powers the landing page, rendering interactive project lists, search filtering, statistics, the ticker track, and community activity feeds (contributors, commits, issues).
- **`js/shared.js`**: Provides core shared utilities including local storage caching with expiration checks, data source fallbacks, navigation toggles, and release badge rendering.
- **`scripts/snapshot.mjs`**: Utility script used to refresh the offline fallback data copy (`data/snapshot.json`).

## Configuration

- **`GITHUB_TOKEN`**: An optional environment variable you can add in Vercel (using a fine-grained token with read-only access to public repositories) to increase GitHub API rate limits and decrease data update latency.

## Inputs and outputs

- **Inputs**: 
  - Repository data from GitHub (top-level folders, README files, Markdown documents, commits, issues, contributors, stars, and releases).
  - Fallback offline data from `data/snapshot.json`.
  - User search queries and navigation inputs via the UI search bars and menus.
- **Outputs**: 
  - Rendered HTML interfaces for the project landing page (`index.html`), documentation hub (`docs/index.html`), 404 error page (`404.html`), and dynamic ecosystem listings.
