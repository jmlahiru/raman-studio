const fs = require('node:fs');
const path = require('node:path');
const { createPackage } = require('@electron/asar');

async function main() {
  const root = path.join(__dirname, '..');
  const staging = path.join(root, 'dist', 'linux-source');
  fs.mkdirSync(staging, { recursive: true });
  for (const file of ['package.json', 'main.cjs', 'workbench', 'build/icon.ico']) {
    const destination = path.join(staging, file);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.cpSync(path.join(root, file), destination, { recursive: true });
  }

  const index = path.join(staging, 'workbench', 'index.html');
  let html = fs.readFileSync(index, 'utf8');
  for (const [original, linux] of [
    ['data-platform="Windows"', 'data-platform="Linux"'],
    ['<title>Raman Studio for Windows</title>', '<title>Raman Studio for Linux</title>'],
    ['class="release-version">Windows</span>', 'class="release-version">Linux</span>'],
    ['this Windows profile.', 'this Linux profile.']
  ]) {
    if (!html.includes(original)) throw new Error('Expected desktop markup missing: ' + original);
    html = html.replace(original, linux);
  }
  fs.writeFileSync(index, html);
  await createPackage(staging, path.join(root, 'dist', 'linux-app.asar'));
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
