/**
 * Build script for dsh-chat-tree.
 *
 * 1. tsc compiles every source into lib/ (host ESM + declaration files).
 * 2. esbuild bundles the client face into lib/client.js in the DSH browser
 *    module format: window.__ModuleLoader__.load({ id, factory }).
 *
 * The client bundle keeps react and @deepseek-ai/* as externals (resolved
 * through the browser module graph) and inlines everything else (zod).
 *
 * Watch mode runs tsc --watch and esbuild --watch side by side. The
 * client-hmr node half stat-polls the served graph bundles, so a rebuilt
 * lib/client.js hot-reloads the browser without a refresh.
 */
import { build } from 'esbuild';
import { execSync, spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

const MODULE_ID = 'dsh-chat-tree';

const clientOptions = {
  entryPoints: ['src/client/index.ts'],
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  target: 'es2020',
  write: false,
  external: ['react', 'react/jsx-runtime', '@deepseek-ai/*'],
  banner: {
    js: [
      'window.__ModuleLoader__.load({',
      '	id: ' + JSON.stringify(MODULE_ID) + ',',
      '	factory: (require) => {',
      '		var module = { exports: {} };',
      '		var exports = module.exports;',
      '		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });',
    ].join('\n'),
  },
  footer: {
    js: '\n\t\treturn module.exports;\n\t}\n});\n',
  },
};

async function writeClient() {
  const result = await build(clientOptions);
  const [out] = result.outputFiles;
  if (!out) throw new Error('esbuild produced no output');
  mkdirSync('lib', { recursive: true });
  writeFileSync('lib/client.js', out.text);
  console.log('lib/client.js written (' + out.text.length + ' bytes)');
}

function compileHost() {
  execSync('npx tsc -p tsconfig.json', { stdio: 'inherit' });
}

async function main() {
  const watch = process.argv.includes('--watch');
  if (!watch) {
    compileHost();
    await writeClient();
    return;
  }
  // Watch: tsc --watch for type-check + host emit, esbuild --watch for the bundle.
  const tsc = spawn('npx', ['tsc', '-p', 'tsconfig.json', '--watch', '--preserveWatchOutput'], { stdio: 'inherit' });
  await build({ ...clientOptions, watch: { onRebuild: () => writeClient() } });
  await writeClient();
  const stop = () => { tsc.kill(); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

await main();
