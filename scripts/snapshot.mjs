// Refreshes data/snapshot.json, the copy shown when GitHub can't be reached.
import { writeFile } from 'node:fs/promises';
import { fetchSite } from '../js/data.mjs';

const site = await fetchSite({ token: process.env.GITHUB_TOKEN });
await writeFile(new URL('../data/snapshot.json', import.meta.url), `${JSON.stringify(site, null, 1)}\n`);
console.log(`Saved ${site.projects.length} projects and ${site.pages.length} docs pages.`);
