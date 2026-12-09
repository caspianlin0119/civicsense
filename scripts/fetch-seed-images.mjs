/**
 * 抓取演示用种子图片（Wikimedia Commons，CC 授权）
 * 产物：
 *   public/seed/*.jpg          图片文件
 *   src/lib/db/seed-images.json 清单（供 seed.ts 引用）
 *   public/seed/CREDITS.md     授权与署名信息
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const API = 'https://commons.wikimedia.org/w/api.php';
const OUT_DIR = path.resolve('public/seed');
const MANIFEST = path.resolve('src/lib/db/seed-images.json');

const QUERIES = [
  { bucket: 'road_damage', q: 'pothole road', want: 10 },
  { bucket: 'road_damage', q: 'damaged asphalt surface', want: 8 },
  { bucket: 'road_damage', q: 'cracked pavement sidewalk', want: 6 },
  { bucket: 'overflowing_bins', q: 'overflowing rubbish bin', want: 10 },
  { bucket: 'overflowing_bins', q: 'litter bin full street', want: 6 },
  { bucket: 'overflowing_bins', q: 'dumpster overflowing', want: 6 },
  { bucket: 'other', q: 'damaged street furniture', want: 5 },
  { bucket: 'other', q: 'broken bollard street', want: 4 },
];

const UA = 'CivicSenseDemo/1.0 (local educational project)';

async function api(params) {
  const url = `${API}?${new URLSearchParams({ format: 'json', origin: '*', ...params })}`;
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json();
}

function stripHtml(s = '') {
  return s
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function slugify(title) {
  return title
    .replace(/^File:/, '')
    .replace(/\.[a-z]+$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}

async function search(query, limit) {
  const data = await api({
    action: 'query',
    generator: 'search',
    gsrsearch: `filetype:bitmap ${query}`,
    gsrnamespace: '6',
    gsrlimit: String(limit),
    prop: 'imageinfo',
    iiprop: 'url|extmetadata|size|mime',
    iiurlwidth: '1100',
  });
  const pages = Object.values(data?.query?.pages ?? {});
  return pages
    .map((p) => {
      const info = p.imageinfo?.[0];
      if (!info) return null;
      const meta = info.extmetadata ?? {};
      const mime = info.mime ?? '';
      if (!/^image\/(jpeg|png|webp)$/.test(mime)) return null;
      const license = stripHtml(meta.LicenseShortName?.value ?? '未知授权');
      const artist = stripHtml(meta.Artist?.value ?? '未署名');
      return {
        title: p.title,
        url: info.thumburl ?? info.url,
        license,
        artist,
        credit: stripHtml(meta.Credit?.value ?? ''),
        descriptionUrl: info.descriptionurl,
        width: info.width,
        height: info.height,
      };
    })
    .filter(Boolean);
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  const seen = new Set();
  const manifest = [];
  const credits = [];

  for (const { bucket, q, want } of QUERIES) {
    let results = [];
    try {
      results = await search(q, want + 4);
    } catch (err) {
      console.warn(`skip ${q}: ${err.message}`);
      continue;
    }
    let taken = 0;
    for (const r of results) {
      if (taken >= want) break;
      if (seen.has(r.title)) continue;
      seen.add(r.title);
      const slug = `${bucket === 'road_damage' ? 'road' : bucket === 'overflowing_bins' ? 'bin' : 'other'}-${slugify(r.title)}`;
      const filename = `${slug}.jpg`;
      try {
        const imgRes = await fetch(r.url, { headers: { 'User-Agent': UA } });
        if (!imgRes.ok) throw new Error(`img ${imgRes.status}`);
        const buf = Buffer.from(await imgRes.arrayBuffer());
        if (buf.length < 12_000) throw new Error('too small');
        await fs.writeFile(path.join(OUT_DIR, filename), buf);
        manifest.push({
          file: `seed/${filename}`,
          category: bucket,
          alt: stripHtml(r.title.replace(/^File:/, '').replace(/\.[a-z]+$/i, '')),
        });
        credits.push(
          `- \`${filename}\` — ${r.title.replace(/^File:/, '')} — ${r.license} — ${r.artist} — ${r.descriptionUrl}`,
        );
        taken += 1;
      } catch (err) {
        console.warn(`  fail ${r.title}: ${err.message}`);
      }
    }
    console.log(`${q}: +${taken}`);
  }

  await fs.mkdir(path.dirname(MANIFEST), { recursive: true });
  await fs.writeFile(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  const byBucket = manifest.reduce((acc, m) => {
    acc[m.category] = (acc[m.category] ?? 0) + 1;
    return acc;
  }, {});
  await fs.writeFile(
    path.join(OUT_DIR, 'CREDITS.md'),
    [
      '# 演示图片来源与授权',
      '',
      '本目录下的图片仅用于 CivicSense 演示数据，全部来自 Wikimedia Commons，',
      '并按各自的授权协议使用。若要在公开部署中使用，请再次核对每张图片的授权与署名要求。',
      '',
      `共 ${manifest.length} 张：${Object.entries(byBucket).map(([k, v]) => `${k} ${v}`).join('，')}`,
      '',
      '## 清单',
      '',
      ...credits,
      '',
    ].join('\n'),
    'utf8',
  );

  console.log(`done: ${manifest.length} images`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
