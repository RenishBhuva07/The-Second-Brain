import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}

interface WebManifest {
  id?: string;
  name?: string;
  short_name?: string;
  description?: string;
  start_url?: string;
  scope?: string;
  display?: string;
  orientation?: string;
  lang?: string;
  theme_color?: string;
  background_color?: string;
  icons?: ManifestIcon[];
}

const rootDir = process.cwd();
const publicDir = path.resolve(rootDir, 'public');
const manifestPath = path.resolve(publicDir, 'site.webmanifest');
const indexHtmlPath = path.resolve(rootDir, 'index.html');

function readPngDimensions(filePath: string): { width: number; height: number } {
  const buf = fs.readFileSync(filePath);
  const pngSignature = '89504e470d0a1a0a';
  assert.equal(
    buf.subarray(0, 8).toString('hex'),
    pngSignature,
    `${path.basename(filePath)} must be a valid PNG file`,
  );
  assert.equal(buf.subarray(12, 16).toString('ascii'), 'IHDR', 'PNG must start with IHDR chunk');
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

test('public/site.webmanifest is valid JSON with expected online-first PWA identity', () => {
  assert.equal(fs.existsSync(manifestPath), true, 'public/site.webmanifest must exist');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as WebManifest;

  assert.equal(manifest.id, '/');
  assert.equal(manifest.name, 'The Second Brain');
  assert.equal(manifest.short_name, 'Second Brain');
  assert.ok(manifest.description && manifest.description.length > 0, 'description must be preserved');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.orientation, 'any');
  assert.equal(manifest.lang, 'en');
  assert.equal(manifest.theme_color, '#E4002B');
  assert.equal(manifest.background_color, '#0E131A');
});

test('manifest declares required standard and maskable icons and all referenced icon files match their dimensions', () => {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as WebManifest;
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length > 0, 'icons array must be present');

  const icon192 = manifest.icons.find((i) => i.src === '/icon-192x192.png');
  const icon512 = manifest.icons.find((i) => i.src === '/icon-512x512.png');
  const iconMaskable = manifest.icons.find((i) => i.src === '/icon-maskable-512x512.png');

  assert.ok(icon192, '192x192 standard icon entry must exist');
  assert.equal(icon192.sizes, '192x192');
  assert.equal(icon192.type, 'image/png');
  assert.equal(icon192.purpose, 'any');

  assert.ok(icon512, '512x512 standard icon entry must exist');
  assert.equal(icon512.sizes, '512x512');
  assert.equal(icon512.type, 'image/png');
  assert.equal(icon512.purpose, 'any');

  assert.ok(iconMaskable, '512x512 maskable icon entry must exist');
  assert.equal(iconMaskable.sizes, '512x512');
  assert.equal(iconMaskable.type, 'image/png');
  assert.equal(iconMaskable.purpose, 'maskable', 'maskable icon must use separate maskable purpose');

  for (const entry of manifest.icons) {
    assert.ok(entry.src.startsWith('/'), `icon src must be root-relative: ${entry.src}`);
    const assetPath = path.resolve(publicDir, entry.src.slice(1));
    assert.equal(fs.existsSync(assetPath), true, `icon file must exist: ${entry.src}`);

    const [expectedW, expectedH] = entry.sizes.split('x').map(Number);
    const { width, height } = readPngDimensions(assetPath);
    assert.equal(width, expectedW, `${entry.src} width must be ${expectedW}`);
    assert.equal(height, expectedH, `${entry.src} height must be ${expectedH}`);
  }
});

test('index.html preserves branding metadata and includes single manifest link and Apple PWA compatibility tags', () => {
  const html = fs.readFileSync(indexHtmlPath, 'utf8');

  const manifestLinks = html.match(/<link[^>]*rel=["']manifest["'][^>]*>/gi) ?? [];
  assert.equal(manifestLinks.length, 1, 'index.html must contain exactly one manifest link');
  assert.match(manifestLinks[0], /href=["']\/site\.webmanifest["']/);

  const themeColorTags = html.match(/<meta[^>]*name=["']theme-color["'][^>]*>/gi) ?? [];
  assert.equal(themeColorTags.length, 1, 'index.html must contain exactly one theme-color meta tag');
  assert.match(themeColorTags[0], /content=["']#E4002B["']/i);

  assert.match(html, /<link[^>]*rel=["']apple-touch-icon["'][^>]*href=["']\/apple-touch-icon\.png["'][^>]*>/i);
  assert.match(html, /<meta[^>]*name=["']apple-mobile-web-app-capable["'][^>]*content=["']yes["'][^>]*>/i);
  assert.match(html, /<meta[^>]*name=["']apple-mobile-web-app-title["'][^>]*content=["']Second Brain["'][^>]*>/i);

  // Preserve existing theme bootstrap & Neural Pulse startup loader
  assert.match(html, /second-brain\.settings/);
  assert.match(html, /id=["']np-boot["']/);
});

test('generic branding assets match official Arctic Rebel variants and Classic assets are preserved', () => {
  const pairs: Array<[string, string]> = [
    ['logo.png', 'logo-arctic.png'],
    ['favicon.svg', 'favicon-arctic.svg'],
    ['favicon-16x16.png', 'favicon-arctic-16x16.png'],
    ['favicon-32x32.png', 'favicon-arctic-32x32.png'],
    ['apple-touch-icon.png', 'apple-touch-icon-arctic.png'],
  ];

  for (const [genericFile, arcticFile] of pairs) {
    const genericBuf = fs.readFileSync(path.resolve(publicDir, genericFile));
    const arcticBuf = fs.readFileSync(path.resolve(publicDir, arcticFile));
    assert.equal(
      genericBuf.equals(arcticBuf),
      true,
      `public/${genericFile} must match official public/${arcticFile}`,
    );
  }

  // Classic assets remain untouched and distinct
  assert.equal(fs.existsSync(path.resolve(publicDir, 'logo-classic.png')), true);
  assert.equal(fs.existsSync(path.resolve(publicDir, 'favicon-classic.svg')), true);
  assert.equal(fs.existsSync(path.resolve(publicDir, 'apple-touch-icon-classic.png')), true);
});
