// Saves your public GitHub repos to client/projects.json for the Projects section.
// Run by .github/workflows/update-projects.yml, or by hand:
//   node .github/scripts/update-projects.mjs
import { writeFile } from 'node:fs/promises';

const USER = 'JeedyWhyte';
const MAX_PROJECTS = 6;
// Repos to leave out. Forks, archived repos and repos with no description are always left out.
const HIDDEN = ['Portfolio-Jeedy', 'BeTechified-Assignments'];

const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'portfolio-projects' };
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

const res = await fetch(`https://api.github.com/users/${USER}/repos?per_page=100&sort=pushed`, { headers });
// Stop here on any problem, so a failed run never wipes the saved list
if (!res.ok) throw new Error(`GitHub answered ${res.status}: ${await res.text()}`);

const projects = (await res.json())
  .filter((repo) => !repo.fork && !repo.archived && !repo.private && repo.description && !HIDDEN.includes(repo.name))
  .slice(0, MAX_PROJECTS)
  .map((repo) => ({
    name: repo.name,
    description: repo.description,
    language: repo.language,
    code: repo.html_url,
    live: repo.homepage || null,
    updated: repo.pushed_at.slice(0, 10),
  }));

if (!projects.length) throw new Error('No repos matched, keeping the saved list');

// Only link to sites that answer. Free hosts can take a while to wake up, so allow 50 seconds.
await Promise.all(projects.map(async (project) => {
  if (!project.live) return;
  const site = await fetch(project.live, { signal: AbortSignal.timeout(50_000) }).catch(() => null);
  if (site?.ok) return;
  console.log(`${project.name}: ${project.live} is not responding, leaving out its link`);
  project.live = null;
}));

await writeFile(new URL('../../client/projects.json', import.meta.url), `${JSON.stringify(projects, null, 2)}\n`);
console.log(`Saved ${projects.length} projects: ${projects.map((p) => p.name).join(', ')}`);
