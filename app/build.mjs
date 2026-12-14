// 소스를 한 장짜리 HTML로 묶는다: node build.mjs → dist/index.html
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

// 원칙 테스트가 하나라도 깨지면 dist를 만들지 않는다 (규칙 한 줄 대신 자동으로 막는다)
if (!process.argv.includes('--skip-principles')) {
  const r = spawnSync(process.execPath, ['--test', '../server/test/api.test.js', '../server/test/legal.test.js', 'test/principles.test.js', 'test/v6.test.js', 'test/audit.test.js', 'test/rules-sources.test.js', 'test/regions.test.js', 'test/polish.test.js'], { encoding: 'utf8' });
  if (r.status !== 0) {
    console.error((r.stdout || '').split('\n').filter((l) => /^not ok|error:|actual|expected/.test(l.trim())).join('\n'));
    console.error('✗ 원칙 테스트 실패: 빌드를 멈춥니다 (test/principles.test.js)');
    process.exit(1);
  }
  console.log('✓ 원칙 테스트 통과');
}

const js = await build({
  entryPoints: ['src/ui/app.js'],
  bundle: true,
  format: 'iife',
  target: ['es2020', 'safari15'],
  minify: false,
  write: false,
  charset: 'utf8',
});
const code = js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = readFileSync('src/ui/styles.css', 'utf8');
const html = readFileSync('src/index.template.html', 'utf8')
  .replace('/*CSS*/', () => css)
  .replace('/*JS*/', () => code);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/index.html', html);
// 웹앱 파일 (PWA 아이콘·manifest·서비스 워커)
if (existsSync('public')) cpSync('public', 'dist', { recursive: true });
// 실제 바이트 (한글은 글자당 3바이트라 글자 수로 재면 작게 나온다) + 휴대폰이 실제로 받는 gzip 크기
{
  const { gzipSync } = await import('node:zlib');
  const bytes = Buffer.byteLength(html, 'utf8');
  console.log(`dist/index.html ${(bytes / 1024).toFixed(1)} KB (${bytes} bytes) · gzip ${(gzipSync(html).length / 1024).toFixed(1)} KB`);
}
