// Builds the developer guide (guide/) into a static site for GitHub Pages:
//
//   npm run guide            →  dist-guide/  (open dist-guide/index.html, or serve the folder)
//
// Each chapter is an HTML fragment in guide/pages/<slug>.html. This script wraps it in the page
// template (guide/template.html) with the chapter list, previous / next links and the page title,
// highlights the code blocks, and copies guide/static/ next to the pages.
//
// Code blocks are written raw in the fragments, inside <pre data-lang="ts" data-file="shared/sim.ts">
// … </pre>: no need to escape < or & by hand. data-file adds a link to that file on GitHub.
// .github/workflows/guide.yml runs this and publishes the result.

import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const SRC = join(ROOT, 'guide');
const OUT = join(ROOT, process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : 'dist-guide');
const REPO = 'https://github.com/kyletaylored/browser-paintball';

/** the chapters, in reading order: slug (guide/pages/<slug>.html), title, one line for the contents */
export const CHAPTERS: { slug: string; title: string; blurb: string }[] = [
  { slug: 'index', title: 'Start here', blurb: 'What this guide is, how the game is laid out, and how it grew in a week.' },
  { slug: 'stack', title: 'The stack', blurb: 'Every tool and library the game uses, and why each one earned its place.' },
  { slug: 'loop', title: 'The game loop', blurb: 'A fixed 120 Hz step inside a variable frame rate, and why that matters.' },
  { slug: 'physics', title: 'Physics without an engine', blurb: 'Movement, paintball flight with drag, collision and dice everyone agrees on.' },
  { slug: 'netcode', title: 'Netcode', blurb: 'An authoritative server, prediction, interpolation, lag compensation, bytes on the wire.' },
  { slug: 'rendering', title: 'The arcade look', blurb: 'three.js, banded toon shading, ink outlines from the depth buffer, and cheap paint.' },
  { slug: 'art', title: 'Models and animation', blurb: 'Models built from code and from Blender scripts, a rig in code, and blended animations.' },
  { slug: 'audio', title: 'Sound', blurb: 'Every effect synthesised in code, placed in 3D, plus team voice chat.' },
  { slug: 'bots', title: 'Bots', blurb: 'A navigation grid, A*, cover spots and aim that is good but beatable.' },
  { slug: 'input', title: 'Controls', blurb: 'Pointer lock, controllers, touch screens, and turning them all into one set of actions.' },
  { slug: 'shipping', title: 'Testing and shipping', blurb: 'Headless tests, CI, one container, and a deploy on every merge.' },
  { slug: 'loadouts', title: 'Designing a loadout system', blurb: 'Gear slots, swappable marker parts, sockets and stats: how you could build it here.' },
  { slug: 'study', title: 'Learning from other games', blurb: 'Using the browser’s developer tools to see how a web game is put together.' },
];

// ---- code highlighting ----------------------------------------------------------------------------

const KEYWORDS = new Set(
  ('const let var function return if else for while do break continue new class extends implements interface type ' +
    'export import from as of in instanceof typeof keyof readonly private public protected static get set async await ' +
    'yield switch case default try catch finally throw this super null undefined true false void override enum declare ' +
    // GLSL
    'uniform varying attribute in out inout float vec2 vec3 vec4 mat3 mat4 int bool sampler2D precision highp mediump')
    .split(' '),
);
const TYPES = /^[A-Z][A-Za-z0-9_]*$/;

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** a small tokenizer: comments, strings, numbers, keywords and type-like names get a class each */
export function highlight(code: string, lang: string): string {
  if (lang === 'text' || lang === 'sh' || lang === 'powershell') return esc(code);
  // '#' starts a comment in python and yaml, '//' and '/* */' everywhere else
  const comment = lang === 'py' || lang === 'yaml' ? String.raw`#[^\n]*` : String.raw`\/\/[^\n]*|\/\*[\s\S]*?\*\/`;
  const re = new RegExp(
    `(${comment})|('(?:\\\\.|[^'\\\\\\n])*'|"(?:\\\\.|[^"\\\\\\n])*"|\`(?:\\\\.|[^\`\\\\])*\`)|(\\b0x[0-9a-fA-F]+\\b|\\b\\d+(?:\\.\\d+)?(?:e-?\\d+)?\\b)|([A-Za-z_$][\\w$]*)`,
    'g',
  );
  let out = '';
  let last = 0;
  for (let m = re.exec(code); m; m = re.exec(code)) {
    out += esc(code.slice(last, m.index));
    last = re.lastIndex;
    const [tok, isComment, str, num, word] = m;
    if (isComment !== undefined) out += `<span class="c">${esc(tok)}</span>`;
    else if (str !== undefined) out += `<span class="s">${esc(tok)}</span>`;
    else if (num !== undefined) out += `<span class="n">${tok}</span>`;
    else if (word !== undefined) {
      if (KEYWORDS.has(word)) out += `<span class="k">${word}</span>`;
      else if (TYPES.test(word) && word.length > 1 && word !== word.toUpperCase()) out += `<span class="t">${word}</span>`;
      else if (code[re.lastIndex] === '(') out += `<span class="f">${word}</span>`;
      else out += word;
    }
  }
  return out + esc(code.slice(last));
}

/** strip the blank first / last lines and the shared indent from a raw code block */
function dedent(code: string): string {
  const lines = code.replace(/^\s*\n/, '').replace(/\s+$/, '').split('\n');
  const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => /^ */.exec(l)![0].length));
  return lines.map((l) => l.slice(indent)).join('\n');
}

function renderCode(html: string): string {
  return html.replace(/<pre data-lang="(\w+)"(?: data-file="([^"]+)")?>([\s\S]*?)<\/pre>/g, (_m, lang: string, file: string | undefined, body: string) => {
    const head = file
      ? `<figcaption><a href="${REPO}/blob/main/${file}">${esc(file)}</a></figcaption>`
      : `<figcaption>${esc(lang === 'ts' ? 'TypeScript' : lang)}</figcaption>`;
    // written raw, but &lt; &gt; &amp; are accepted too (and mean the character)
    const raw = body.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    return `<figure class="code">${head}<pre><code class="lang-${lang}">${highlight(dedent(raw), lang)}</code></pre></figure>`;
  });
}

// ---- pages ---------------------------------------------------------------------------------------

function nav(current: string): string {
  return CHAPTERS.map((c, i) => {
    const href = c.slug === 'index' ? './' : `${c.slug}.html`;
    const num = i === 0 ? '★' : String(i).padStart(2, '0');
    const here = c.slug === current ? ' aria-current="page"' : '';
    return `<li><a href="${href}"${here}><span class="num">${num}</span>${esc(c.title)}</a></li>`;
  }).join('\n');
}

function pager(i: number): string {
  const prev = CHAPTERS[i - 1];
  const next = CHAPTERS[i + 1];
  const link = (c: (typeof CHAPTERS)[number], dir: 'prev' | 'next') =>
    `<a class="${dir}" href="${c.slug === 'index' ? './' : c.slug + '.html'}"><small>${dir === 'prev' ? '← Previous' : 'Next →'}</small>${esc(c.title)}</a>`;
  return `<nav class="pager">${prev ? link(prev, 'prev') : '<span></span>'}${next ? link(next, 'next') : '<span></span>'}</nav>`;
}

/** the chapter list on the start page */
function contents(): string {
  return `<ol class="contents">${CHAPTERS.slice(1)
    .map((c, i) => `<li><a href="${c.slug}.html"><span class="num">${String(i + 1).padStart(2, '0')}</span><strong>${esc(c.title)}</strong><span>${esc(c.blurb)}</span></a></li>`)
    .join('\n')}</ol>`;
}

export function build(): void {
  const template = readFileSync(join(SRC, 'template.html'), 'utf8');
  if (existsSync(OUT)) rmSync(OUT, { recursive: true });
  mkdirSync(OUT, { recursive: true });
  cpSync(join(SRC, 'static'), OUT, { recursive: true });

  CHAPTERS.forEach((c, i) => {
    let body = readFileSync(join(SRC, 'pages', `${c.slug}.html`), 'utf8');
    body = renderCode(body)
      .replace('<!-- contents -->', contents())
      // tables scroll sideways in their own box on a phone, instead of widening the page
      .replace(/<table>([\s\S]*?)<\/table>/g, '<div class="table-wrap"><table>$1</table></div>');
    const page = template
      .replaceAll('{{title}}', c.slug === 'index' ? 'Splat Arena: a developer’s guide' : `${esc(c.title)} · Splat Arena guide`)
      .replaceAll('{{description}}', esc(c.blurb))
      .replace('{{chapter}}', i === 0 ? 'Start here' : `Chapter ${i}`)
      .replace('{{nav}}', nav(c.slug))
      .replace('{{body}}', body)
      .replace('{{pager}}', pager(i))
      .replaceAll('{{repo}}', REPO);
    writeFileSync(join(OUT, c.slug === 'index' ? 'index.html' : `${c.slug}.html`), page);
  });
  // GitHub Pages: serve the files as they are (no Jekyll processing)
  writeFileSync(join(OUT, '.nojekyll'), '');
  console.log(`guide: ${CHAPTERS.length} pages → ${OUT}`);
}

build();
