const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

test('build/icon.ico has valid Windows ICO header and multi-size PNG layers', () => {
  const icoPath = path.join(ROOT, 'build', 'icon.ico');
  assert.ok(fs.existsSync(icoPath), 'build/icon.ico must exist');

  const buf = fs.readFileSync(icoPath);
  assert.ok(buf.length > 64, 'build/icon.ico must not be empty');
  assert.equal(buf.readUInt16LE(0), 0, 'ICO reserved header must be 0');
  assert.equal(buf.readUInt16LE(2), 1, 'ICO type must be 1');

  const count = buf.readUInt16LE(4);
  assert.ok(count >= 6, `ICO must contain at least 6 layers, got ${count}`);

  const foundSizes = new Set();
  for (let i = 0; i < count; i += 1) {
    const dirOff = 6 + i * 16;
    const width = buf[dirOff] === 0 ? 256 : buf[dirOff];
    const height = buf[dirOff + 1] === 0 ? 256 : buf[dirOff + 1];
    const bytesInRes = buf.readUInt32LE(dirOff + 8);
    const imageOffset = buf.readUInt32LE(dirOff + 12);

    assert.equal(width, height, `ICO layer ${i} must be square`);
    assert.ok(imageOffset + bytesInRes <= buf.length, `ICO layer ${i} payload out of bounds`);

    const layerBuf = buf.subarray(imageOffset, imageOffset + bytesInRes);
    assert.ok(
      layerBuf.subarray(0, 8).equals(PNG_SIGNATURE),
      `ICO layer ${width}x${height} must be a valid PNG payload`
    );

    const ihdrWidth = layerBuf.readUInt32BE(16);
    const ihdrHeight = layerBuf.readUInt32BE(20);
    assert.equal(ihdrWidth, width, `PNG IHDR width mismatch for ${width}x${height}`);
    assert.equal(ihdrHeight, height, `PNG IHDR height mismatch for ${width}x${height}`);
    foundSizes.add(width);
  }

  for (const requiredSize of [16, 32, 48, 64, 128, 256]) {
    assert.ok(foundSizes.has(requiredSize), `ICO missing required ${requiredSize}x${requiredSize} layer`);
  }
});

test('build/icon.png and public/favicon.svg exist and are valid', () => {
  const pngPath = path.join(ROOT, 'build', 'icon.png');
  assert.ok(fs.existsSync(pngPath), 'build/icon.png must exist');
  const png = fs.readFileSync(pngPath);
  assert.ok(png.subarray(0, 8).equals(PNG_SIGNATURE), 'build/icon.png must have valid PNG signature');
  assert.equal(png.readUInt32BE(16), 512, 'build/icon.png width should be 512');
  assert.equal(png.readUInt32BE(20), 512, 'build/icon.png height should be 512');

  const svgPath = path.join(ROOT, 'public', 'favicon.svg');
  assert.ok(fs.existsSync(svgPath), 'public/favicon.svg must exist');
  const svg = fs.readFileSync(svgPath, 'utf8');
  assert.match(svg, /<svg\b/);
  assert.match(svg, /viewBox="0 0 512 512"/);
});

test('package.json, README.md, index.html, and i18n use Vela branding with upgrade compatibility', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'vela');
  assert.equal(pkg.author, 'Vela');
  assert.match(pkg.description, /^Vela\b/);

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.match(
    readme,
    /(?:^#\s+Vela\b|<h1\b[^>]*>[\s\S]*?\bVela\b[\s\S]*?<\/h1>)/m,
    'README.md heading must include Vela branding'
  );
  assert.match(
    readme,
    /https:\/\/github\.com\/[A-Za-z0-9_.-]+\/Vela\/releases\/tag\/v\d+\.\d+\.\d+/,
    'README.md must contain a valid Vela GitHub release tag URL'
  );
  assert.match(
    readme,
    /`(?:Vela_\d+\.\d+\.\d+_x64-setup|Vela Setup \d+\.\d+\.\d+)\.exe`/,
    'README.md must reference the Vela installer filename format (Tauri)'
  );

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /<title>Vela\b/);
  assert.match(html, /href="\.\/favicon\.svg"/);

  const i18n = fs.readFileSync(path.join(ROOT, 'src', 'i18n', 'translations.ts'), 'utf8');
  assert.match(i18n, /appName:\s*'Vela'/);
});

test('core project files contain no unintended legacy FolioMD brand references', () => {
  const allowedLegacyPatternsByFile = {
    'package.json': [/"appId":\s*"com\.foliomd\.viewer"/g],
    'src/utils/storageMigration.ts': [
      /'foliomd-tabs-v2'/g,
      /'foliomd-active-tab-v2'/g,
      /'foliomd-theme'/g,
      /'foliomd-locale'/g,
      /'foliomd-style'/g,
      /'foliomd-font-size'/g,
      /legacy FolioMD/g,
    ],
  };

  const filesToScan = [
    'package.json',
    'index.html',
    'README.md',
    'LICENSE',
    'src/components/TopBar.tsx',
    'src/components/VelaLogo.tsx',
    'src/data/mockData.ts',
    'src/i18n/translations.ts',
    'src/types/document.ts',
    'src/utils/fileSave.ts',
    'src/utils/storageMigration.ts',
  ];

  for (const relPath of filesToScan) {
    let content = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
    const allowedPatterns = allowedLegacyPatternsByFile[relPath] ?? [];
    for (const pattern of allowedPatterns) {
      content = content.replace(pattern, '');
    }
    assert.equal(
      /folio/i.test(content),
      false,
      `${relPath} should not contain unintended legacy FolioMD/folio references`
    );
  }
});
