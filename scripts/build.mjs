import { spawn } from 'node:child_process';

const rawArg = process.argv[2]?.trim();

function runCommand(command, args) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    child.on('exit', (code) => resolve(code ?? 1));
    child.on('error', (err) => {
      console.error(err.message);
      resolve(1);
    });
  });
}

if (!rawArg) {
  const code = await runCommand('npx', ['vite', 'build']);
  process.exit(code);
}

const normalized = rawArg.replace(/^\./, '').toLowerCase();

const TARGET_MAP = {
  rpm: 'rpm',
  dmg: 'dmg',
  appimage: 'appimage',
  deb: 'deb',
  exe: 'nsis',
  nsis: 'nsis',
  msi: 'msi',
};

const bundleTarget = TARGET_MAP[normalized];

if (!bundleTarget) {
  console.error(
    `Unknown build target "${rawArg}". Supported extensions: rpm, dmg, AppImage, deb, exe, msi`,
  );
  process.exit(1);
}

const code = await runCommand('npx', ['tauri', 'build', '--bundles', bundleTarget]);
process.exit(code);
