import { fetchSite } from '../js/data.mjs';

// Reads the repository on request and lets Vercel's CDN cache the answer, so a
// push shows up within minutes and visitors don't use up GitHub's rate limit.
export default async function handler(req, res) {
  const token = process.env.GITHUB_TOKEN;
  try {
    const site = await fetchSite({ token });
    // Without a token GitHub allows 60 requests an hour, and a refresh takes 6.
    const maxAge = token ? 60 : 600;
    res.setHeader('Cache-Control', `public, max-age=0, s-maxage=${maxAge}, stale-while-revalidate=60`);
    res.status(200).json(site);
  } catch (error) {
    console.error(error);
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({ error: 'GitHub is unavailable' });
  }
}
