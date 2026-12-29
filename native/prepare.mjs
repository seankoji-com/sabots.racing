// Fetches the one native dependency, the pinned WebView2 SDK, and checks its hash before unpacking.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION = '1.0.4370.26';
const SHA256 = '1c0dacac84b70109b3fd42f90c53a0ba942abc3a87590d7a4e0ccd86e4a06cf4';

const out = resolve(fileURLToPath(new URL('../.artifacts/sabots-racing-native', import.meta.url)));
const archive = join(out, `webview2-${VERSION}.zip`);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

await mkdir(out, { recursive: true });
let bytes = await readFile(archive).catch(() => null);
if (!bytes || sha256(bytes) !== SHA256) {
  const url = `https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/${VERSION}/microsoft.web.webview2.${VERSION}.nupkg`;
  const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!response.ok) throw new Error(`WebView2 SDK download failed: ${response.status}`);
  bytes = Buffer.from(await response.arrayBuffer());
  if (sha256(bytes) !== SHA256) throw new Error(`WebView2 SDK hash mismatch: ${sha256(bytes)}`);
  await writeFile(archive, bytes);
}
const sdk = join(out, 'webview2');
await rm(sdk, { recursive: true, force: true });
await mkdir(sdk);
// Windows' tar reads zip files; GNU tar does not.
if (process.platform === 'win32') execFileSync(join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', archive, '-C', sdk]);
else execFileSync('unzip', ['-q', archive, '-d', sdk]);
console.log(`WebView2 SDK ${VERSION} ready.`);
