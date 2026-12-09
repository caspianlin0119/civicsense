/**
 * 清理与定稿演示图片清单：剔除搜索噪声，按前缀归类，重建 seed-images.json
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const DIR = path.resolve('public/seed');
const MANIFEST = path.resolve('src/lib/db/seed-images.json');

const DROP = new Set([
  'bin-basura.jpg',
  'bin-cow-dog-waste-bins.jpg',
  'bin-limerick-here-is-a-proper-litter-bin-5770754097.jpg',
  'bin-recycling-instructions-217172182.jpg',
  'bin-restm-ll.jpg',
  'other-asvadurov-fire-damaged-06.jpg',
  'other-croydon-remains-of-reeves-furniture-store-geograph-org-uk-25.jpg',
  'other-m-nster-liudgerhaus-und-di-zesanbibliothek-2014-0303.jpg',
  'road-backview-of-four-storey-tenement-4617884247.jpg',
  'road-georgia-abkhasia-gagra-51-wmid5852706.jpg',
  'road-asphaltdamageset002-8k-png-color.jpg',
]);

function humanize(name) {
  return name
    .replace(/\.jpg$/, '')
    .replace(/^(road|bin|other)-/, '')
    .replace(/geograph-org-uk-\d+/g, '')
    .replace(/-\d{6,}$/g, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function main() {
  const all = (await fs.readdir(DIR)).filter((f) => f.endsWith('.jpg'));
  const removed = [];
  for (const file of all) {
    if (DROP.has(file)) {
      await fs.unlink(path.join(DIR, file));
      removed.push(file);
    }
  }

  const kept = (await fs.readdir(DIR)).filter((f) => f.endsWith('.jpg')).sort();
  const manifest = kept.map((file) => {
    const category = file.startsWith('road-')
      ? 'road_damage'
      : file.startsWith('bin-')
        ? 'overflowing_bins'
        : 'other';
    return { file: `seed/${file}`, category, alt: humanize(file) };
  });

  await fs.writeFile(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  const counts = manifest.reduce((acc, m) => {
    acc[m.category] = (acc[m.category] ?? 0) + 1;
    return acc;
  }, {});
  console.log(`removed ${removed.length}, kept ${manifest.length}`, counts);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
