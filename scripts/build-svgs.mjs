// Generates the README SVGs (dark + light) for the SamsarDev profile.
//
//   node scripts/build-svgs.mjs                 # banner, metro, figures and stats (stats from data/github-raw.json)
//   node scripts/build-svgs.mjs --fetch         # refresh GitHub data first (GH_TOKEN env var or `gh auth token`)
//   node scripts/build-svgs.mjs --only=stats    # only the daily stats card (used by the GitHub Action)
//
// No npm dependencies. Fonts are subset with `pyftsubset` (fonttools) when available so each SVG stays small;
// without it the full fonts are embedded and a warning is printed.
import { readFileSync, writeFileSync, mkdtempSync, existsSync, rmSync } from 'node:fs';
import { execSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const cv = JSON.parse(readFileSync(join(root, 'data/profile.json'), 'utf8'));
const only = process.argv.find((a) => a.startsWith('--only='))?.split('=')[1]?.split(',');
const wants = (name) => !only || only.includes(name);

// ---------- Palettes: values copied verbatim from samsar-site/src/styles/theme.css ----------
const THEMES = {
  dark: {
    bg: '#0a0e0c', surface: '#131916', subtle: '#1c2420', text: '#e8e6e1', muted: '#9aa39e', faint: '#5c6660',
    accent: '#00a86b', accentSoft: '#1f7a5c', glow: '#00a86b', link: '#19c3b0', border: 'rgba(154,163,158,0.12)',
    lines: { ai: '#19c3b0', backend: '#00a86b', frontend: '#f4a300', cloud: '#9aa39e', leadership: '#e8e6e1' },
    heat: ['#1c2420', '#1f7a5c', '#00a86b', '#1fbf84', '#19c3b0'],
  },
  light: {
    bg: '#fffdf7', surface: '#f5f0e8', subtle: '#eae3d5', text: '#2b2b2b', muted: '#5b6370', faint: '#9ca3af',
    accent: '#8a5a00', accentSoft: '#f4a300', glow: '#f7c948', link: '#0369a1', border: 'rgba(91,99,112,0.15)',
    lines: { ai: '#0369a1', backend: '#8a5a00', frontend: '#b22222', cloud: '#5b6370', leadership: '#f4a300' },
    heat: ['#eae3d5', '#f7c948', '#f4a300', '#8a5a00', '#2b2b2b'],
  },
};

// ---------- Fonts: GitHub renders README SVGs as <img>, so fonts must be embedded ----------
const FONTS = {
  display: { family: 'Space Grotesk', weight: 700, file: 'space-grotesk-700.woff2' },
  body: { family: 'Manrope', weight: 400, file: 'manrope-400.woff2' },
  mono: { family: 'JetBrains Mono', weight: 400, file: 'jetbrains-mono-400.woff2' },
};
const fontCss = (...keys) => `/*FONTS:${keys.join(',')}*/`;

const subsetCmd = (() => {
  if (process.env.PYFTSUBSET) return process.env.PYFTSUBSET;
  if (spawnSync('pyftsubset', ['--help'], { stdio: 'ignore' }).status === 0) return 'pyftsubset';
  if (spawnSync('uvx', ['--version'], { stdio: 'ignore' }).status === 0) return 'uvx --from fonttools[woff] pyftsubset';
  return null;
})();
if (!subsetCmd) console.warn('! pyftsubset not found: embedding full fonts (install fonttools[woff] for smaller SVGs)');

function fontFace(key, text) {
  const { family, weight, file } = FONTS[key];
  const src = join(root, 'scripts/fonts', file);
  let data = readFileSync(src);
  if (subsetCmd) {
    const dir = mkdtempSync(join(tmpdir(), 'svgfont-'));
    writeFileSync(join(dir, 'chars.txt'), text);
    const out = join(dir, 'out.woff2');
    const res = spawnSync(`${subsetCmd} "${src}" --text-file="${join(dir, 'chars.txt')}" --flavor=woff2 --output-file="${out}"`, { shell: true, stdio: 'pipe' });
    if (res.status === 0 && existsSync(out)) data = readFileSync(out);
    else console.warn(`! subsetting ${file} failed, embedding full font`);
    rmSync(dir, { recursive: true, force: true });
  }
  return `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${data.toString('base64')}) format('woff2');}`;
}

/** Replaces the /*FONTS:...*\/ marker with subset @font-face rules covering every glyph the SVG draws. */
function embedFonts(svg) {
  const visible = svg
    .replace(/<style>[\s\S]*?<\/style>/, '')
    .replace(/<title[\s\S]*?<\/desc>/, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'");
  const chars = [...new Set(visible + ' ')].join('');
  return svg.replace(/\/\*FONTS:([a-z,]+)\*\//, (_, keys) => keys.split(',').map((k) => fontFace(k, chars)).join(''));
}

const REDUCED = `@media (prefers-reduced-motion: reduce){*{animation:none!important}}`;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&#39;');
const write = (name, svg) => {
  const final = embedFonts(svg);
  writeFileSync(join(root, 'assets', name), final);
  console.log(`assets/${name}  ${(final.length / 1024).toFixed(1)} KB`);
};
/** Station label: first word on top, the rest below (same rule as the site's metro). */
const stationLines = (company) => {
  const [first, ...rest] = company.split(' ');
  return rest.length ? [first, rest.join(' ')] : [company];
};

// Same "step" greca used by src/components/maya/placeholders/GrecaBorder.astro
const grecaPath = (x0, y, width, h = 24, w = 48) => {
  let d = `M${x0} ${y + h / 2}`;
  for (let x = x0; x < x0 + width; x += w) d += ` H${x + 12} V${y} H${x + 24} V${y + h} H${x + 36} V${y + h / 2} H${x + 48}`;
  return d;
};

// ============================================================================
// 1. BANNER — "Samsar." wordmark + typing roles + greca that draws itself
// ============================================================================
function banner(t, name) {
  const W = 1280, H = 320;
  const phrases = cv.roles_cycle;
  const per = 4; // seconds per phrase
  const total = per * phrases.length;
  const charW = 22 * 0.6; // JetBrains Mono advance width ≈ 0.6em
  const typeX = 82;
  const phraseCss = phrases
    .map((p, i) => {
      const a = ((i * per) / total) * 100, b = (((i + 1) * per) / total) * 100;
      const typeEnd = a + (1.4 / total) * 100;
      return `
      #p${i}{opacity:0;animation:vis${i} ${total}s infinite}
      @keyframes vis${i}{0%,${a.toFixed(2)}%{opacity:0}${(a + 0.01).toFixed(2)}%,${(b - 0.01).toFixed(2)}%{opacity:1}${b.toFixed(2)}%,100%{opacity:0}}
      #c${i}{animation:type${i} ${total}s infinite steps(1)}
      @keyframes type${i}{${Array.from({ length: p.length + 1 }, (_, k) => `${(a + ((typeEnd - a) * k) / p.length).toFixed(3)}%{transform:translateX(${(k * charW).toFixed(1)}px)}`).join('')}100%{transform:translateX(${(p.length * charW).toFixed(1)}px)}}`;
    })
    .join('');
  const greca = grecaPath(0, H - 30, W + 48, 22);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t d">
<title id="t">Samsar — ${esc(cv.name)}</title>
<desc id="d">${esc(cv.headline)}. ${esc(cv.focus)}. ${esc(cv.tagline)}.</desc>
<style>${fontCss('display', 'body', 'mono')}
.wm{font:700 112px 'Space Grotesk',system-ui,sans-serif;fill:${t.text};letter-spacing:-3px}
.tag{font:400 30px Manrope,system-ui,sans-serif;fill:${t.muted}}
.mono{font:400 22px 'JetBrains Mono',monospace}
.pill{font:400 17px 'JetBrains Mono',monospace;fill:${t.accent}}
.url{font:400 20px 'JetBrains Mono',monospace;fill:${t.text}}
.in{opacity:0;animation:in .4s cubic-bezier(.16,1,.3,1) forwards}
@keyframes in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
#greca{stroke-dasharray:4200;stroke-dashoffset:4200;animation:draw 3s .3s cubic-bezier(.16,1,.3,1) forwards}
@keyframes draw{to{stroke-dashoffset:0}}
#dot{animation:pulse 3.2s 1s ease-in-out infinite}
@keyframes pulse{0%,100%{opacity:1}50%{opacity:.45}}
.cursor{animation:blink 1s steps(1) infinite}@keyframes blink{50%{opacity:0}}
#glow{animation:drift 14s ease-in-out infinite alternate}@keyframes drift{to{transform:translateX(-60px)}}
${phraseCss}
${REDUCED}
@media (prefers-reduced-motion: reduce){#p0{opacity:1}#greca{stroke-dashoffset:0}.in{opacity:1}[id^=c]{display:none}}
</style>
<defs>
  <radialGradient id="g" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${t.glow}" stop-opacity=".22"/><stop offset="1" stop-color="${t.glow}" stop-opacity="0"/></radialGradient>
  <clipPath id="clip"><rect width="${W}" height="${H}" rx="16"/></clipPath>
</defs>
<g clip-path="url(#clip)">
<rect width="${W}" height="${H}" fill="${t.bg}"/>
<ellipse id="glow" cx="900" cy="150" rx="420" ry="230" fill="url(#g)"/>
<!-- Quetzal placeholder silhouette (same shape as QuetzalSilhouette.astro), opacity ≤ 0.10 -->
<g transform="translate(1010 18) scale(1.25)" opacity="0.08" aria-hidden="true">
  <path d="M100 20 C60 50 40 90 40 140 C60 120 80 110 100 110 C120 110 140 120 160 140 C160 90 140 50 100 20 Z" fill="${t.accent}"/>
  <circle cx="100" cy="70" r="12" fill="${t.bg}"/>
</g>
<g class="in" style="animation-delay:.05s"><text x="74" y="132" class="wm">Samsar<tspan id="dot" fill="${name === 'dark' ? t.accent : t.accentSoft}">.</tspan></text></g>
<text x="80" y="184" class="tag in" style="animation-delay:.15s">${esc(cv.tagline)}</text>
<g class="mono in" style="animation-delay:.25s">
  <text x="${typeX - 2}" y="240" fill="${t.accent}">›</text>
  ${phrases
    .map(
      (p, i) => `<g id="p${i}"><text x="${typeX + 20}" y="240" fill="${t.text}" xml:space="preserve">${esc(p)}</text>
    <g id="c${i}"><rect x="${typeX + 20}" y="219" width="${W}" height="30" fill="${t.bg}"/><rect class="cursor" x="${typeX + 21}" y="222" width="11" height="24" fill="${t.accent}"/></g></g>`,
    )
    .join('\n  ')}
</g>
<text x="80" y="276" class="pill in" style="animation-delay:.35s">${cv.pillars.map((p) => esc(p.name)).join('  ·  ')}</text>
<text x="${W - 76}" y="276" class="url in" text-anchor="end" style="animation-delay:.4s">${esc(cv.site)}</text>
<path id="greca" d="${greca}" fill="none" stroke="${t.accentSoft}" stroke-opacity="${name === 'dark' ? 0.5 : 0.6}" stroke-width="2"/>
</g>
</svg>`;
}

// ============================================================================
// 2. METRO — career lines (areas) × stations (roles), drawn in sequence
// ============================================================================
function metro(t, name) {
  const W = 1280, padL = 230, padR = 90;
  const roles = cv.roles;
  const areas = cv.areas;
  const top = 118, gap = 50;
  const H = top + gap * (areas.length - 1) + 100;
  const step = (W - padL - padR) / (roles.length - 1);
  const X = (i) => padL + i * step;
  const Y = (a) => top + areas.findIndex((x) => x.id === a) * gap;

  let lines = '', stations = '', labels = '', delay = 0;
  areas.forEach((a, ai) => {
    const idx = roles.map((r, i) => (r.area.includes(a.id) ? i : -1)).filter((i) => i >= 0);
    const x1 = X(idx[0]), x2 = X(idx[idx.length - 1]), y = Y(a.id);
    const len = Math.max(1, x2 - x1);
    const color = t.lines[a.id];
    lines += `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${color}" stroke-width="7" stroke-linecap="round" style="stroke-dasharray:${len};stroke-dashoffset:${len};animation-delay:${(ai * 0.25).toFixed(2)}s" class="ln"/>`;
    labels += `<g class="fade" style="animation-delay:${(ai * 0.25).toFixed(2)}s"><rect x="24" y="${y - 13}" width="172" height="26" rx="13" fill="${color}" fill-opacity="${name === 'dark' ? 0.14 : 0.16}" stroke="${color}" stroke-opacity=".55"/><text x="110" y="${y + 5}" text-anchor="middle" class="lbl" fill="${t.text}">${esc(a.label)}</text></g>`;
  });
  roles.forEach((r, i) => {
    const x = X(i);
    const ys = r.area.map(Y).sort((a, b) => a - b);
    delay = 0.9 + i * 0.12;
    // interchange capsule linking all lines the role belongs to
    stations += `<g class="fade" style="animation-delay:${delay.toFixed(2)}s">`;
    if (ys.length > 1)
      stations += `<rect x="${x - 11}" y="${ys[0] - 11}" width="22" height="${ys[ys.length - 1] - ys[0] + 22}" rx="11" fill="${t.bg}" stroke="${t.text}" stroke-width="2.5"/>`;
    ys.forEach((y) => (stations += `<circle cx="${x}" cy="${y}" r="${ys.length > 1 ? 5 : 8}" fill="${ys.length > 1 ? t.text : t.bg}" stroke="${t.text}" stroke-width="${ys.length > 1 ? 0 : 3}"/>`));
    const lbl = stationLines(r.company);
    lbl.forEach((l, k) => (stations += `<text x="${x}" y="${(lbl.length === 1 ? 49 : 40) + k * 18}" text-anchor="middle" class="co">${esc(l)}</text>`));
    stations += `<line x1="${x}" y1="70" x2="${x}" y2="${ys[0] - 16}" stroke="${t.faint}" stroke-dasharray="2 4"/>`;
    stations += `<text x="${x}" y="${H - 30}" text-anchor="middle" class="yr">${r.start.slice(0, 4)}</text></g>`;
    if (r.current) {
      stations += `<circle class="ping" cx="${x}" cy="${ys[0]}" r="14" fill="none" stroke="${t.accent === '#8a5a00' ? t.accentSoft : t.accent}" stroke-width="2"/>`;
      stations += `<text x="${x}" y="${H - 12}" text-anchor="middle" class="now">HOY</text>`;
    }
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t d">
<title id="t">Trayectoria profesional ${cv.roles[0].start.slice(0, 4)}–hoy</title>
<desc id="d">${esc(roles.map((r) => `${r.start.slice(0, 4)}: ${r.role} en ${r.company}`).join('. '))}.</desc>
<style>${fontCss('display', 'mono')}
.co{font:700 14px 'Space Grotesk',system-ui,sans-serif;fill:${t.text}}
.yr{font:400 13px 'JetBrains Mono',monospace;fill:${t.muted}}
.now{font:400 11px 'JetBrains Mono',monospace;fill:${t.accent};letter-spacing:2px}
.lbl{font:400 12.5px 'JetBrains Mono',monospace}
.ln{animation:draw 1.4s cubic-bezier(.16,1,.3,1) forwards}
@keyframes draw{to{stroke-dashoffset:0}}
.fade{opacity:0;animation:in .4s ease-out forwards}@keyframes in{to{opacity:1}}
.ping{transform-box:fill-box;transform-origin:center;animation:ping 2.4s 2.4s ease-out infinite;opacity:0}
@keyframes ping{0%{opacity:.9;transform:scale(.6)}100%{opacity:0;transform:scale(1.9)}}
${REDUCED}@media (prefers-reduced-motion: reduce){.ln{stroke-dashoffset:0!important}.fade{opacity:1}}
</style>
<rect width="${W}" height="${H}" rx="16" fill="${t.surface}" stroke="${t.border}"/>
<line x1="${padL - 20}" y1="${H - 52}" x2="${W - padR + 20}" y2="${H - 52}" stroke="${t.border}"/>
${labels}
${lines}
${stations}
</svg>`;
}

// ============================================================================
// 3. FIGURES — "estela de cifras" (impact numbers straight from the CV)
// ============================================================================
function figures(t, name) {
  const W = 1280, H = 232, n = cv.figures.length, pad = 24, gap = 16;
  const cw = (W - pad * 2 - gap * (n - 1)) / n;
  const cards = cv.figures
    .map((f, i) => {
      const x = pad + i * (cw + gap);
      return `<g class="fade" style="animation-delay:${(i * 0.12).toFixed(2)}s">
  <rect x="${x}" y="24" width="${cw}" height="${H - 48}" rx="12" fill="${t.surface}" stroke="${t.border}"/>
  <rect x="${x + 20}" y="24" width="28" height="4" fill="${t.accentSoft}" class="bar" style="animation-delay:${(0.3 + i * 0.12).toFixed(2)}s"/>
  <text x="${x + 20}" y="88" class="num">${esc(f.value)}<tspan class="unit" dx="4">${esc(f.unit)}</tspan></text>
  <text x="${x + 20}" y="122" class="lab">${wrap(f.label, 26).map((l, k) => `<tspan x="${x + 20}" dy="${k ? 18 : 0}">${esc(l)}</tspan>`).join('')}</text>
  <text x="${x + 20}" y="${H - 44}" class="src">${esc(f.source.toUpperCase())}</text>
</g>`;
    })
    .join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t d">
<title id="t">Impacto en cifras</title>
<desc id="d">${esc(cv.figures.map((f) => `${f.value}${f.unit} ${f.label} (${f.source})`).join('; '))}.</desc>
<style>${fontCss('display', 'body', 'mono')}
.num{font:700 46px 'Space Grotesk',system-ui,sans-serif;fill:${t.text};letter-spacing:-1px}
.unit{font:700 24px 'Space Grotesk',system-ui,sans-serif;fill:${name === 'dark' ? t.accent : t.accent}}
.lab{font:400 14.5px Manrope,system-ui,sans-serif;fill:${t.muted}}
.src{font:400 11px 'JetBrains Mono',monospace;fill:${t.accent};letter-spacing:1.5px}
.fade{opacity:0;animation:in .4s cubic-bezier(.16,1,.3,1) forwards}
@keyframes in{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
.bar{transform-box:fill-box;transform-origin:left;transform:scaleX(0);animation:grow .4s ease-out forwards}@keyframes grow{to{transform:scaleX(1)}}
${REDUCED}@media (prefers-reduced-motion: reduce){.fade{opacity:1}.bar{transform:none}}
</style>
${cards}
</svg>`;
}
function wrap(s, max) {
  const out = [''];
  for (const w of s.split(' ')) {
    if ((out[out.length - 1] + ' ' + w).trim().length > max) out.push(w);
    else out[out.length - 1] = (out[out.length - 1] + ' ' + w).trim();
  }
  return out;
}

// ============================================================================
// 4. STATS — GitHub activity replacing WakaTime (GraphQL API only)
// ============================================================================
async function loadGithub() {
  const rawPath = join(root, 'data/github-raw.json');
  if (process.argv.includes('--fetch')) {
    const token = process.env.GH_TOKEN || execSync('gh auth token').toString().trim();
    const query = `query{viewer{login
      repositories(ownerAffiliations:OWNER,privacy:PUBLIC,isFork:false,first:100){totalCount nodes{name languages(first:10,orderBy:{field:SIZE,direction:DESC}){edges{size node{name}}}}}
      contributionsCollection{totalCommitContributions totalPullRequestContributions restrictedContributionsCount
        contributionCalendar{totalContributions weeks{contributionDays{date contributionCount}}}}}}`;
    const res = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'samsardev-profile-svgs' },
      body: JSON.stringify({ query }),
    });
    const body = await res.text();
    if (!res.ok || JSON.parse(body).errors) throw new Error(`GitHub GraphQL failed (${res.status}): ${body.slice(0, 300)}`);
    writeFileSync(rawPath, body);
  }
  if (!existsSync(rawPath)) throw new Error('data/github-raw.json not found: run with --fetch');
  const v = JSON.parse(readFileSync(rawPath, 'utf8')).data.viewer;
  const days = v.contributionsCollection.contributionCalendar.weeks.flatMap((w) => w.contributionDays);
  let longest = 0, run = 0;
  for (const d of days) (run = d.contributionCount ? run + 1 : 0), (longest = Math.max(longest, run));
  const bytes = {};
  for (const r of v.repositories.nodes) for (const e of r.languages.edges) bytes[e.node.name] = (bytes[e.node.name] || 0) + e.size;
  const sum = Object.values(bytes).reduce((a, b) => a + b, 0);
  const langs = Object.entries(bytes).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n, b]) => ({ name: n, pct: (b / sum) * 100 }));
  const gh = {
    login: v.login, total: v.contributionsCollection.contributionCalendar.totalContributions,
    commits: v.contributionsCollection.totalCommitContributions, prs: v.contributionsCollection.totalPullRequestContributions,
    privateContribs: v.contributionsCollection.restrictedContributionsCount, repos: v.repositories.totalCount,
    longest, langs, weeks: v.contributionsCollection.contributionCalendar.weeks.map((w) => w.contributionDays.map((d) => d.contributionCount)),
    generated: new Date().toISOString().slice(0, 10),
  };
  return gh;
}

function stats(t, name, gh) {
  const W = 1280, H = 268;
  const weeks = gh.weeks.slice(-52);
  const cell = 11, cg = 3, hx = 28, hy = 92;
  const max = Math.max(...weeks.flat());
  const level = (c) => (c === 0 ? 0 : Math.min(4, Math.ceil((c / max) * 4)));
  let heat = '';
  weeks.forEach((w, wi) =>
    w.forEach((c, di) => {
      heat += `<rect x="${hx + wi * (cell + cg)}" y="${hy + di * (cell + cg)}" width="${cell}" height="${cell}" rx="2.5" fill="${t.heat[level(c)]}" class="c" style="animation-delay:${(wi * 0.018).toFixed(3)}s"/>`;
    }),
  );
  const heatW = 52 * (cell + cg);
  const kpis = [
    [gh.total.toLocaleString('en-US'), 'contribuciones · 12 meses'],
    [`${gh.longest} días`, 'racha más larga'],
    [String(gh.repos), 'repos públicos'],
    [String(gh.prs), 'pull requests'],
  ];
  const kx = hx + heatW + 46;
  const kpiSvg = kpis
    .map(([v, l], i) => {
      const x = kx + (i % 2) * 230, y = 30 + Math.floor(i / 2) * 84;
      return `<text x="${x}" y="${y + 40}" class="kv">${esc(v)}</text><text x="${x}" y="${y + 62}" class="kl">${esc(l.toUpperCase())}</text>`;
    })
    .join('');
  const lx = kx, ly = 236, lw = W - kx - 34;
  let acc = 0;
  const langBar = gh.langs
    .map((l, i) => {
      const w = (l.pct / 100) * lw;
      const r = `<rect x="${lx + acc}" y="${ly}" width="${Math.max(0, w - 2)}" height="8" fill="${Object.values(t.lines)[i % 5]}"/>`;
      acc += w;
      return r;
    })
    .join('');
  const langLeg = gh.langs.slice(0, 4).map((l, i) => `<tspan fill="${Object.values(t.lines)[i % 5]}">●</tspan><tspan dx="5">${esc(l.name)} ${l.pct.toFixed(0)}%</tspan>`).join('<tspan dx="14"> </tspan>');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t d">
<title id="t">Actividad en GitHub</title>
<desc id="d">${gh.total} contribuciones en los últimos 12 meses, racha más larga de ${gh.longest} días, ${gh.repos} repositorios públicos, ${gh.prs} pull requests. Lenguajes: ${gh.langs.map((l) => `${l.name} ${l.pct.toFixed(0)}%`).join(', ')}.</desc>
<style>${fontCss('display', 'mono')}
.h{font:700 20px 'Space Grotesk',system-ui,sans-serif;fill:${t.text}}
.eb{font:400 12px 'JetBrains Mono',monospace;fill:${t.accent};letter-spacing:2px}
.kv{font:700 36px 'Space Grotesk',system-ui,sans-serif;fill:${t.text}}
.kl,.ft{font:400 11px 'JetBrains Mono',monospace;fill:${t.muted};letter-spacing:1.2px}
.lg{font:400 12px 'JetBrains Mono',monospace;fill:${t.muted}}
.c{opacity:0;animation:in .4s ease-out forwards}@keyframes in{to{opacity:1}}
${REDUCED}@media (prefers-reduced-motion: reduce){.c{opacity:1}}
</style>
<rect width="${W}" height="${H}" rx="16" fill="${t.surface}" stroke="${t.border}"/>
<text x="${hx}" y="44" class="eb">ACTIVIDAD · @${esc(gh.login.toUpperCase())}</text>
<text x="${hx}" y="72" class="h">Cada cuadro es un día en el último año</text>
${heat}
<text x="${hx}" y="${hy + 7 * (cell + cg) + 26}" class="ft">FUENTE: API DE GITHUB · INCLUYE ${gh.privateContribs.toLocaleString('en-US')} CONTRIBUCIONES PRIVADAS · ${gh.generated}</text>
${kpiSvg}
<text x="${lx}" y="${ly - 10}" class="lg">${langLeg}</text>
${langBar}
</svg>`;
}

// ---------- Build ----------
const gh = wants('stats') ? await loadGithub() : null;
for (const [name, t] of Object.entries(THEMES)) {
  if (wants('banner')) write(`banner-${name}.svg`, banner(t, name));
  if (wants('metro')) write(`metro-${name}.svg`, metro(t, name));
  if (wants('figures')) write(`figures-${name}.svg`, figures(t, name));
  if (gh) write(`stats-${name}.svg`, stats(t, name, gh));
}
