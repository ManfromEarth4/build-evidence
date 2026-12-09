export const UNITS = { ms: 1, s: 1000, us: 0.001 };

function delimiterFor(text) {
  const counts = new Map([[',', 0], [';', 0], ['\t', 0]]);
  let quoted = false;
  for (const character of text) {
    if (character === '"') quoted = !quoted;
    if (quoted) continue;
    if ('\r\n'.includes(character)) break;
    if (counts.has(character)) counts.set(character, counts.get(character) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0][0];
}

function decodeRows(text, delimiter) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  let closed = false;

  function pushField() {
    row.push(field.trim());
    field = '';
    closed = false;
  }

  function pushRow() {
    pushField();
    if (row.some(Boolean)) rows.push(row);
    row = [];
  }

  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (quoted) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index++;
        } else {
          quoted = false;
          closed = true;
        }
      } else field += character;
    } else if (character === delimiter) {
      pushField();
    } else if (character === '\r' || character === '\n') {
      pushRow();
      if (character === '\r' && text[index + 1] === '\n') index++;
    } else if (character === '"') {
      if (closed || field.trim()) throw new Error('Unexpected quote in the table. Check the file or choose its delimiter.');
      quoted = true;
      field = '';
    } else if (closed) {
      if (character.trim()) throw new Error('Unexpected text after a quoted field. Check the file or choose its delimiter.');
    } else field += character;
  }

  if (quoted) throw new Error('A quoted field is missing its closing quote.');
  if (row.length || field) pushRow();
  return rows;
}

function parseValue(value, decimalComma) {
  if (value == null || value === '') return NaN;
  if (decimalComma) value = value.replace(',', '.');
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) return NaN;
  return Number(value);
}

export function readTable(contents, options = {}) {
  const text = contents.replace(/^\uFEFF/, '').replace(/^(?:[ \t]*(?:\r\n|\n|\r))+/, '');
  if (!text.trim()) throw new Error('The file is empty. Choose a table with one row per frame.');
  const delimiter = options.delimiter || delimiterFor(text);
  const decimalComma = delimiter !== ',';
  const rows = decodeRows(text, delimiter);
  if (!rows.length) throw new Error('The file has no data rows.');
  const [first, second] = rows;
  const looksLikeHeader = first.some((value, index) => value !== '' && !Number.isFinite(parseValue(value, decimalComma))
    && (!second || Number.isFinite(parseValue(second[index], decimalComma))));
  const hasHeader = options.header ?? looksLikeHeader;
  const header = hasHeader ? rows.shift() : [];
  const width = header.length || rows[0]?.length || 0;
  if (!rows.length || width === 0) throw new Error('No sample rows follow the header.');
  const columns = Array.from({length: width}, (_, index) => header[index] || `Column ${index + 1}`);
  return {columns, rows, decimalComma, delimiter, hasHeader};
}

export function suggestedColumn(columns) {
  const candidates = columns.map((name, index) => ({name, index}))
    .filter(({name}) => /frame[ _-]*(?:time|duration)|(?:time|duration)[ _-]*per[ _-]*frame|ms[ _-]*between[ _-]*presents/i.test(name));
  if (candidates.length === 1) return candidates[0].index;
  return columns.length === 1 ? 0 : -1;
}

export function suggestedUnit(name) {
  if (/(?:^|[\s_[\]()/-])(?:µs|μs|us|microseconds?)(?:$|[\s_[\]()/-])/i.test(name)) return 'us';
  if (/(?:^|[\s_[\]()/-])(?:s|sec|seconds?)(?:$|[\s_[\]()/-])/i.test(name)) return 's';
  return 'ms';
}

export function frameTimes(table, column, unit) {
  const values = [];
  const points = [];
  let skipped = 0;
  const factor = UNITS[unit];
  for (const row of table.rows) {
    const value = parseValue(row[column], table.decimalComma) * factor;
    if (Number.isFinite(value) && value > 0) {
      values.push(value);
      points.push(value);
    } else {
      skipped++;
      points.push(null);
    }
  }
  return {values, points, skipped};
}

export function summarize(values, targetFps) {
  if (!values.length || !Number.isFinite(targetFps) || targetFps <= 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const count = sorted.length;
  const budget = 1000 / targetFps;
  const over = values.reduce((total, value) => total + (value > budget), 0);
  const percentile = fraction => sorted[Math.ceil(fraction * count) - 1];
  return {count, over, rate: over * 100 / count, p50: percentile(0.50), p95: percentile(0.95), p99: percentile(0.99), max: sorted[count - 1]};
}

function sampleCapture(label, count, base, spikeEvery, spikeSize, smallSpike) {
  const rows = ['Frame,Frame Time (ms)'];
  for (let index = 1; index <= count; index++) {
    const variation = Math.sin(index * 0.61) * 0.8 + Math.cos(index * 0.13) * 0.6;
    const spike = index % spikeEvery === 0 ? spikeSize : Number(index % 13 === 0) * smallSpike;
    rows.push(`${index},${(base + variation + spike).toFixed(3)}`);
  }
  return {name: label, raw: rows.join('\n')};
}

export function demoCaptures() {
  return [sampleCapture('sample-baseline.csv', 720, 15.8, 41, 22, 6.6), sampleCapture('sample-candidate.csv', 720, 13.2, 83, 13, 1.7)];
}
