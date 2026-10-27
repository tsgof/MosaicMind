import crypto from 'node:crypto';
import { deflateSync } from 'node:zlib';
export const fixtureVersion = 'mindmap-desktop-v1';
const uuid = (key) => {
  const bytes = crypto
    .createHash('sha256')
    .update(fixtureVersion + ':' + key)
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const h = bytes.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};
function background() {
  const crc = (bytes) => {
    let n = 0xffffffff;
    for (const b of bytes) {
      n ^= b;
      for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
    }
    return (n ^ 0xffffffff) >>> 0;
  };
  const chunk = (kind, bytes) => {
    const name = Buffer.from(kind),
      size = Buffer.alloc(4),
      sum = Buffer.alloc(4);
    size.writeUInt32BE(bytes.length);
    sum.writeUInt32BE(crc(Buffer.concat([name, bytes])));
    return Buffer.concat([size, name, bytes, sum]);
  };
  const width = 1920,
    height = 1080,
    raw = Buffer.alloc((width * 3 + 1) * height),
    header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * (width * 3 + 1) + 1 + x * 3;
      raw[i] = 100 + (x % 128);
      raw[i + 1] = 120 + (y % 128);
      raw[i + 2] = 160;
    }
  return (
    'data:image/png;base64,' +
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(raw)),
      chunk('IEND', Buffer.alloc(0)),
    ]).toString('base64')
  );
}
export function fixtures() {
  return [
    ['anchor', 1],
    ['small', 40],
    ['medium', 500],
    ['large', 4800],
    ['deep', 127],
    ['long-text', 180],
    ['relations', 400],
    ['background', 300],
  ].map(([key, count]) => {
    const id = uuid(key),
      ids = Array.from({ length: count }, (_, i) => uuid(key + ':topic:' + i));
    const document = {
      schemaVersion: 1,
      id,
      projectId: null,
      title: '桌面基准 · ' + key,
      rootId: ids[0],
      layout: 'bilateral',
      gap: 32,
      palette: 'branches',
      background: 'dots',
      topics: ids.map((tid, i) => ({
        id: tid,
        mapId: id,
        parentId: i ? ids[key === 'deep' ? i - 1 : Math.floor((i - 1) / 6)] : null,
        role: i ? 'topic' : 'main',
        order: i ? (key === 'deep' ? 0 : (i - 1) % 6) : 0,
        text: i
          ? key === 'long-text'
            ? '中文长文本，检查输入与换行、完整可读性。'.repeat(24)
            : `主题 ${i} · 合成数据`
          : '桌面基准中心',
        note: i % 7 === 0 ? '合成备注，不包含用户数据。' : '',
        side: 'auto',
        collapsed: false,
        locked: false,
        x: 0,
        y: 0,
        style: { fontSize: i ? 16 : 22, width: i ? 180 : 220, color: null, fill: null, border: null, bold: !i },
      })),
      relationships: Array.from(
        { length: key === 'relations' ? 2000 : key === 'deep' ? 0 : Math.floor(count / 10) },
        (_, i) => ({
          id: uuid(key + ':relation:' + i),
          mapId: id,
          sourceId: ids[1 + (i % (count - 1))],
          targetId: ids[(i * 17 + 9) % count],
          label: i % 4 === 0 ? '中文关联 ' + i : '',
          direction: 'forward',
          line: 'dashed',
          color: '#9a83af',
        }),
      ).filter((r) => r.sourceId !== r.targetId),
    };
    const byId = new Map(document.topics.map((t) => [t.id, t]));
    document.relationships = document.relationships.filter(
      (r) => byId.get(r.sourceId).parentId !== r.targetId && byId.get(r.targetId).parentId !== r.sourceId,
    );
    if (key === 'background') document.backgroundImage = { data: background(), fit: 'cover', opacity: 35 };
    return { key, document, sha256: crypto.createHash('sha256').update(JSON.stringify(document)).digest('hex') };
  });
}
export const targets = {
  definition:
    'Renderer event or dispatch to correct DOM + layout completion + second rAF; polling/controller wall times are listed separately. Natural memory only; no forced GC.',
  smallMedium: {
    coldOpenMs: 2000,
    switchMs: 700,
    inputP95Ms: 50,
    actionP95Ms: 200,
    saveMs: 1500,
    exportMs: 5000,
    closeMs: 2000,
  },
  large: {
    coldOpenMs: 5000,
    switchMs: 1500,
    inputP95Ms: 150,
    actionP95Ms: 500,
    saveMs: 3000,
    exportMs: 15000,
    closeMs: 3000,
  },
  processCloseMs: 20000,
  trend: { cycles: 12, discardWarmup: 2, jsAllowanceMiB: 32, processAllowanceMiB: 64, relativeAllowance: 0.1 },
  note: 'Proposed desktop budgets: existing 50ms input / 2s first-open / 700ms warm-switch guide small/medium; large map allowances are explicit, not pre-existing release promises. Long-text/relations/background use medium budgets; deep uses large action budget. Natural growth is a bounded observation, not proof of no leak.',
};
