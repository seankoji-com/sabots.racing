// Assembles the Windows package from a built SabotsRacing.exe and the web build:
// `layout/` is what the GDK's makepkg packs, `SabotsRacing/` is the plain folder to hand to a friend.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const digest = bytes => ({ bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });

export const SHELL_IMAGES = {
  'Logo100x100.png': [100, 100],
  'Logo150x150.png': [150, 150],
  'Logo44x44.png': [44, 44],
  'SplashScreenImage.png': [1920, 1080],
};

/** Throws unless `bytes` is a 64-bit Windows program (not a DLL) in the windowed subsystem. */
export function checkExecutable(bytes) {
  const coff = bytes.length >= 64 ? bytes.readUInt32LE(60) : 0;
  if (bytes.subarray(0, 2).toString() !== 'MZ' || coff < 64 || coff + 94 > bytes.length
      || bytes.readUInt32LE(coff) !== 0x4550 || bytes.readUInt16LE(coff + 4) !== 0x8664
      || (bytes.readUInt16LE(coff + 22) & 0x2002) !== 0x2 || bytes.readUInt16LE(coff + 24) !== 0x20b
      || bytes.readUInt16LE(coff + 92) !== 2)
    throw new Error('SabotsRacing.exe must be an AMD64 windowed PE32+ executable.');
  if (bytes.includes(Buffer.from('--remote-debugging-port', 'utf16le')))
    throw new Error('SabotsRacing.exe is the TOMTOM_DEBUG_PORT test build, which must not be shipped.');
}

async function walk(directory) {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  return entries.filter(entry => entry.isFile())
    .map(entry => relative(directory, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .sort();
}

export async function stage({ executable, loader, licence, web, output, gdk = here }) {
  const program = await readFile(executable);
  checkExecutable(program);
  const content = await walk(web).catch(() => []);
  if (!content.includes('index.html')) throw new Error(`No web build in ${web}: run npm run build first.`);
  if (content.some(name => name.startsWith('assets/unity/'))) throw new Error(`${web} is the website's build, with the Unity player: run npm run build first.`);

  const game = join(output, 'SabotsRacing');
  const layout = join(output, 'layout');
  const shared = [
    ['SabotsRacing.exe', executable],
    ['WebView2Loader.dll', loader],
    ['licenses/WebView2-LICENSE.txt', licence],
    ...content.map(name => [`content/${name}`, join(web, name)]),
  ];
  const packaged = [...shared, ['MicrosoftGame.config', join(gdk, 'MicrosoftGame.config.pc-test')]];
  const config = await readFile(join(gdk, 'MicrosoftGame.config.pc-test'), 'utf8');
  for (const [name, [width, height]] of Object.entries(SHELL_IMAGES)) {
    const image = await readFile(join(gdk, 'logos', name));
    if (!config.includes(`="${name}"`) || image.length < 24
        || image.readUInt32BE(16) !== width || image.readUInt32BE(20) !== height)
      throw new Error(`Invalid or undeclared Windows shell image: ${name}`);
    packaged.push([name, join(gdk, 'logos', name)]);
  }

  const inventory = {};
  const folders = [[game, [...shared, ['READ ME.txt', join(here, '../READ ME.txt')]]], [layout, packaged]];
  // Nothing is deleted until every input is a file that exists and none sits in a folder about to be emptied.
  for (const [, source] of folders.flatMap(([, files]) => files)) {
    if (!(await stat(source)).isFile()) throw new Error(`Input is not a file: ${source}`);
    const outside = directory => {
      const path = relative(directory, source); // ignores letter case on Windows, as its files do
      return path === '..' || path.startsWith(`..${sep}`) || isAbsolute(path);
    };
    if (![game, layout].every(outside))
      throw new Error(`Input is inside a folder the stager empties: ${source}`);
  }
  // Every run starts empty so that no stale file is shipped.
  for (const [directory, files] of folders) {
    await rm(directory, { recursive: true, force: true });
    for (const [name, source] of files) {
      const target = join(directory, name);
      await mkdir(dirname(target), { recursive: true });
      await copyFile(source, target);
      const copy = digest(await readFile(target));
      if (copy.sha256 !== digest(await readFile(source)).sha256) throw new Error(`Bad copy: ${name}`);
      if (directory === game) inventory[name] = copy;
    }
  }
  await writeFile(join(output, 'inventory.json'), JSON.stringify({ version: 1, files: inventory }, null, 2) + '\n');
  return inventory;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3) throw new Error('Usage: node native/gdk/stage-pc.mjs <path-to-SabotsRacing.exe>');
  const sdk = join(root, '.artifacts/sabots-racing-native/webview2');
  const output = join(root, '.artifacts/pc-local');
  const files = await stage({
    executable: resolve(process.argv[2]),
    loader: join(sdk, 'build/native/x64/WebView2Loader.dll'),
    licence: join(sdk, 'LICENSE.txt'),
    web: join(root, 'dist'),
    output,
  });
  const zip = join(output, 'SabotsRacing-windows-x64.zip');
  await rm(zip, { force: true });
  // Windows' tar writes zip files when the name asks for one.
  if (process.platform === 'win32') execFileSync(join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-a', '-cf', zip, 'SabotsRacing'], { cwd: output });
  else execFileSync('zip', ['-q', '-r', '-X', zip, 'SabotsRacing'], { cwd: output });
  const archive = digest(await readFile(zip));
  console.log(`Staged ${Object.keys(files).length} files.\n${zip}\n${archive.bytes} bytes, SHA-256 ${archive.sha256}`);
}
