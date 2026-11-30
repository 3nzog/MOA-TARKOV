// `tauri build` refuses to build when a Tauri npm package and its Rust crate
// are on different major.minor releases ("Found version mismatched Tauri
// packages") — which broke the .bat once, after a plugin was added with npm
// pulling newer releases than Cargo. This keeps the two locks in step.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const npmLock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as { packages: Record<string, { version?: string }> };
const cargoLock = readFileSync('src-tauri/Cargo.lock', 'utf8');

const npmVersion = (pkg: string) => npmLock.packages[`node_modules/${pkg}`]?.version ?? null;
const crateVersion = (name: string) => new RegExp(`name = "${name}"\\r?\\nversion = "([^"]+)"`).exec(cargoLock)?.[1] ?? null;
const minor = (v: string | null) => v?.split('.').slice(0, 2).join('.') ?? null;

const pairs = Object.keys(npmLock.packages)
  .map((k) => k.replace(/^node_modules\//, ''))
  .filter((k) => /^@tauri-apps\/(api|plugin-[a-z-]+)$/.test(k))
  .map((pkg) => [pkg, pkg === '@tauri-apps/api' ? 'tauri' : `tauri-${pkg.split('/')[1]}`] as const);

describe('Tauri npm packages and Rust crates', () => {
  it('there are some to compare', () => {
    expect(pairs.length).toBeGreaterThan(3);
  });

  it.each(pairs)('%s is on the same major.minor as the crate %s', (pkg, crate) => {
    const js = npmVersion(pkg);
    const rs = crateVersion(crate);
    expect(rs, `${crate} is not in Cargo.lock`).not.toBeNull();
    expect(minor(js), `${pkg} ${js} vs ${crate} ${rs}`).toBe(minor(rs));
  });
});
