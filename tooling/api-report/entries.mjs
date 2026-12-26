// Shared by api-report.mjs and check-api-changeset.mjs: which API reports must exist.
// Driven by each publishable package's `exports` map so a new subpath cannot escape the lock.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** `.` -> `core`, `./edit-hooks` -> `core-edit-hooks`. `pkgName` is the unscoped package name. */
export function reportName(pkgName, exportKey) {
  return exportKey === '.' ? pkgName : `${pkgName}-${exportKey.slice(2).replaceAll('/', '-')}`;
}

/** The d.ts a consumer's `import` resolves to for an exports-map entry. */
function typesOf(condition) {
  if (typeof condition === 'string') return undefined;
  return condition.import?.types ?? condition.types;
}

function publishedManifest(pkgDir, pkg) {
  const dir = pkg.publishConfig?.directory;
  if (!dir) return pkg;
  const path = join(pkgDir, dir, 'package.json');
  if (!existsSync(path)) throw new Error(`${path} does not exist - run "pnpm build" first`);
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function listEntries(root = repoRoot) {
  const entries = [];
  for (const dir of readdirSync(join(root, 'packages'), { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const pkgDir = join(root, 'packages', dir.name);
    const pkgPath = join(pkgDir, 'package.json');
    if (!existsSync(pkgPath)) continue;
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    if (pkg.private === true) continue;
    // `publishConfig.directory` (Angular): the consumer gets that directory's manifest, which the
    // build writes. Read its `exports`, or the package would silently escape the lock.
    const published = publishedManifest(pkgDir, pkg);
    if (!published.exports) continue;
    for (const [key, condition] of Object.entries(published.exports)) {
      const types = typesOf(condition);
      if (!types) continue; // e.g. "./package.json"
      entries.push({
        pkgName: pkg.name,
        pkgDir,
        pkgPath,
        name: reportName(pkg.name.split('/').pop(), key),
        dts: resolve(pkgDir, pkg.publishConfig?.directory ?? '.', types),
      });
    }
  }
  return entries;
}

