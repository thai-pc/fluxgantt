#!/usr/bin/env node
// Packs every publishable package whose version is not on npm yet, for release.yml.
//
// The workflow builds in a job with no OIDC token and publishes the tarballs in another one, so no
// dependency or build script ever shares a job with the token that can publish. `pnpm pack` is what
// rewrites `workspace:*` and applies `publishConfig`, which plain `npm publish <tarball>` does not.
//
// Writes into <outDir>: one tarball and one release-notes file per package, and manifest.txt with a
// `name version tarball notes` line each, dependencies first. Prints `count=<n>` for GITHUB_OUTPUT.
//
// Run after `pnpm build`: node tooling/scripts/pack-unpublished.mjs <outDir>
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

const outDir = resolve(process.argv[2] ?? 'release-artifact');
mkdirSync(outDir, { recursive: true });

const ignored = new Set(JSON.parse(readFileSync('.changeset/config.json', 'utf8')).ignore ?? []);

const packages = [];
for (const entry of readdirSync('packages', { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const dir = join('packages', entry.name);
  let pkg;
  try {
    pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') continue;
    throw error;
  }
  if (pkg.private !== true && !ignored.has(pkg.name)) packages.push({ dir, pkg });
}

// Dependencies first: a wrapper must not be on npm before the core version it pins.
const byName = new Map(packages.map((p) => [p.pkg.name, p]));
const ordered = [];
const seen = new Set();
const visit = (p) => {
  if (seen.has(p)) return;
  seen.add(p);
  for (const dep of Object.keys(p.pkg.dependencies ?? {})) {
    if (byName.has(dep)) visit(byName.get(dep));
  }
  ordered.push(p);
};
packages.forEach(visit);

/** True when the registry has this exact version. Any failure but "not found" aborts. */
function isPublished(spec) {
  try {
    return execFileSync('npm', ['view', spec, 'version'], { encoding: 'utf8', stdio: 'pipe' }).trim() !== '';
  } catch (error) {
    if (String(error.stderr).includes('E404')) return false;
    throw error;
  }
}

/** The CHANGELOG section of one version, without its heading. */
function releaseNotes(dir, version) {
  const lines = readFileSync(join(dir, 'CHANGELOG.md'), 'utf8').split('\n');
  const start = lines.indexOf(`## ${version}`);
  if (start === -1) throw new Error(`${dir}/CHANGELOG.md has no "## ${version}" section`);
  const end = lines.findIndex((line, i) => i > start && line.startsWith('## '));
  return lines.slice(start + 1, end === -1 ? undefined : end).join('\n').trim();
}

const manifest = [];
for (const { dir, pkg } of ordered) {
  if (isPublished(`${pkg.name}@${pkg.version}`)) continue;
  const output = execFileSync('pnpm', ['pack', '--pack-destination', outDir], {
    cwd: dir,
    encoding: 'utf8',
  });
  const tarball = basename(output.trim().split('\n').at(-1));
  const notes = tarball.replace(/\.tgz$/, '.md');
  writeFileSync(join(outDir, notes), `${releaseNotes(dir, pkg.version)}\n`);
  manifest.push(`${pkg.name} ${pkg.version} ${tarball} ${notes}`);
}

writeFileSync(join(outDir, 'manifest.txt'), manifest.map((line) => `${line}\n`).join(''));
console.log(`count=${manifest.length}`);
