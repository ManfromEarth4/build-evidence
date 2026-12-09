import { demoCaptures, frameTimes, readTable, suggestedColumn, suggestedUnit, summarize } from './budget-core.js';

const captureGrid = document.querySelector('#capture-grid');
const template = document.querySelector('#capture-template');
const target = document.querySelector('#target');
const guardrail = document.querySelector('#guardrail');
const context = document.querySelector('#context');
const targetNote = document.querySelector('#target-note');
const summary = document.querySelector('#summary');
const results = document.querySelector('#results-content');
const scorecards = document.querySelector('#scorecards');
const legend = document.querySelector('#legend');
const timeline = document.querySelector('#timeline');
const chartDescription = document.querySelector('#chart-description');
const download = document.querySelector('#export');
const number = new Intl.NumberFormat('en-US', {maximumFractionDigits: 2});
const maxSize = 12 * 1024 * 1024;
const captures = [
  {label: 'Baseline', key: 'A', color: '#8eb19d'},
  {label: 'Candidate', key: 'B', color: '#d4c842'},
];
let view;

function node(tag, content, style) {
  const element = document.createElement(tag);
  if (content) element.textContent = content;
  if (style) element.className = style;
  return element;
}

function status(capture, message, error = false) {
  capture.status.textContent = message;
  capture.status.classList.toggle('error', error);
}

function setupCapture(capture) {
  capture.element = template.content.firstElementChild.cloneNode(true);
  capture.element.querySelector('.letter').textContent = capture.key;
  capture.element.querySelector('h3').textContent = capture.label;
  for (const selector of ['capture-file', 'delimiter', 'header-mode', 'column', 'unit', 'capture-status', 'clear-capture']) {
    const key = { 'capture-file': 'file', 'header-mode': 'header', 'capture-status': 'status', 'clear-capture': 'clear' }[selector] || selector;
    capture[key] = capture.element.querySelector(`.${selector}`);
  }
  capture.clear.setAttribute('aria-label', `Remove ${capture.label.toLowerCase()} capture`);
  captureGrid.append(capture.element);
  capture.file.addEventListener('change', () => {
    const file = capture.file.files?.[0];
    if (file) readCaptureFile(capture, file);
  });
  capture.element.addEventListener('dragover', event => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    capture.element.classList.add('dragover');
  });
  capture.element.addEventListener('dragleave', event => {
    if (!capture.element.contains(event.relatedTarget)) capture.element.classList.remove('dragover');
  });
  capture.element.addEventListener('drop', event => {
    const file = event.dataTransfer.files[0];
    capture.element.classList.remove('dragover');
    if (!file) return;
    event.preventDefault();
    capture.file.value = '';
    readCaptureFile(capture, file);
  });
  capture.clear.addEventListener('click', () => resetCapture(capture));
  capture.delimiter.addEventListener('change', () => parseCapture(capture));
  capture.header.addEventListener('change', () => parseCapture(capture));
  capture.column.addEventListener('change', () => {
    if (capture.column.value !== '') capture.unit.value = suggestedUnit(capture.table.columns[Number(capture.column.value)]);
    analyzeCapture(capture);
  });
  capture.unit.addEventListener('change', () => analyzeCapture(capture));
}

async function readCaptureFile(capture, file) {
  const pending = Symbol();
  capture.pending = pending;
  resetCapture(capture, false);
  capture.clear.hidden = false;
  try {
    if (file.size > maxSize) throw new Error('This file exceeds 12 MB. Export a shorter capture.');
    status(capture, `Reading ${file.name}…`);
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (capture.pending !== pending) return;
    const encoding = bytes[0] === 255 && bytes[1] === 254 ? 'utf-16le' : bytes[0] === 254 && bytes[1] === 255 ? 'utf-16be' : 'utf-8';
    const raw = new TextDecoder(encoding, {fatal: true}).decode(bytes);
    loadCapture(capture, {name: file.name, raw});
  } catch (error) {
    if (capture.pending !== pending) return;
    status(capture, error instanceof TypeError ? 'Could not read this file as text. Export UTF-8 CSV, TSV or TXT.' : error.message, true);
  }
}

function clearColumns(capture) {
  capture.column.replaceChildren(new Option('Choose a file first', ''));
  capture.column.disabled = true;
  capture.unit.disabled = true;
  capture.unit.value = 'ms';
}

function resetCapture(capture, clearFile = true) {
  capture.data = null;
  capture.table = null;
  capture.raw = null;
  capture.name = '';
  if (clearFile) {
    capture.pending = null;
    capture.file.value = '';
    capture.delimiter.value = 'auto';
    capture.header.value = 'auto';
  }
  capture.clear.hidden = true;
  clearColumns(capture);
  status(capture, 'Waiting for a capture.');
  updateResults();
}

function loadCapture(capture, {name, raw}) {
  capture.name = name;
  capture.raw = raw;
  capture.clear.hidden = false;
  parseCapture(capture);
}

function parseCapture(capture) {
  if (capture.raw == null) return;
  capture.data = null;
  capture.table = null;
  clearColumns(capture);
  try {
    const delimiter = capture.delimiter.value;
    const header = capture.header.value;
    capture.table = readTable(capture.raw, {
      delimiter: delimiter === 'auto' ? undefined : delimiter === 'tab' ? '\t' : delimiter,
      header: header === 'auto' ? undefined : header === 'yes',
    });
    const {columns} = capture.table;
    const suggested = suggestedColumn(columns);
    capture.column.replaceChildren(new Option('Choose a column', ''), ...columns.map((name, index) => new Option(name.length > 120 ? `${name.slice(0, 117)}…` : name, index)));
    capture.column.disabled = false;
    if (suggested >= 0) {
      capture.column.value = suggested;
      capture.unit.value = suggestedUnit(columns[suggested]);
    }
    analyzeCapture(capture);
  } catch (error) {
    status(capture, error.message, true);
    updateResults();
  }
}

function analyzeCapture(capture) {
  capture.data = null;
  const {column, unit} = capture;
  unit.disabled = column.value === '';
  if (column.value === '') {
    status(capture, `${capture.name} · Select the frame-duration column to continue.`);
  } else {
    const data = frameTimes(capture.table, Number(column.value), unit.value);
    if (!data.values.length) {
      status(capture, 'This column has no positive numeric durations. Try a different column or delimiter.', true);
    } else {
      capture.data = data;
      const skipped = data.skipped ? ` · ${number.format(data.skipped)} skipped` : '';
      const firstRow = capture.table.hasHeader ? 'header row' : 'starts with frame data';
      status(capture, `${capture.name} · ${number.format(data.values.length)} frames${skipped} · ${firstRow}`);
    }
  }
  updateResults();
}

function formatMs(value) {
  if (value >= 1e9) return `${value.toExponential(2)} ms`;
  if (value > 0 && value < 0.01) return '<0.01 ms';
  if (value < 0 && value > -0.01) return '−<0.01 ms';
  return `${number.format(value)} ms`;
}

function formatRate(value) {
  if (value > 0 && value < 0.01) return '<0.01%';
  return `${number.format(value)}%`;
}

function formatDelta(value, formatter, unit = '') {
  if (value === 0) return `${formatter(0)}${unit}`;
  return `${value > 0 ? '+' : '−'}${formatter(Math.abs(value))}${unit}`;
}

function createCard(capture) {
  const {metrics, key, label, name, pass} = capture;
  const card = node('article', '', 'panel scorecard');
  const heading = node('header');
  const headingText = node('div');
  headingText.append(node('h3', `${key} · ${label}`), node('p', name));
  heading.append(headingText, node('span', pass ? 'Guardrail met' : 'Guardrail missed', `state ${pass ? 'met' : 'missed'}`));
  const details = node('dl', '', 'metrics');
  const items = [['p50', formatMs(metrics.p50)], ['p95', formatMs(metrics.p95)], ['p99', formatMs(metrics.p99)], ['Over budget', formatRate(metrics.rate)]];
  for (const [term, value] of items) {
    const metric = node('div');
    metric.append(node('dt', term), node('dd', value));
    if (term === 'Over budget') metric.lastChild.title = `${metrics.over} of ${metrics.count} frames`;
    details.append(metric);
  }
  const skipped = capture.data.skipped ? ` · ${number.format(capture.data.skipped)} skipped` : '';
  const counts = node('p', `${number.format(metrics.over)} of ${number.format(metrics.count)} frames over budget${skipped}. Peak ${formatMs(metrics.max)} at frame row ${number.format(capture.peakRow)}.`, 'section-copy');
  card.append(heading, details, counts);
  return card;
}

function updateResults() {
  const fps = target.valueAsNumber;
  const allowed = guardrail.valueAsNumber;
  const valid = Number.isFinite(fps) && fps >= 1 && fps <= 1000 && Number.isFinite(allowed) && allowed >= 0 && allowed <= 100;
  targetNote.classList.toggle('error', !valid);
  targetNote.textContent = valid ? `${formatMs(1000 / fps)} per frame · up to ${formatRate(allowed)} may exceed this budget.` : 'Use an FPS target from 1 to 1,000 and a guardrail from 0 to 100%.';
  const active = valid ? captures.filter(capture => capture.data).map(capture => {
    const metrics = summarize(capture.data.values, fps);
    const peakRow = capture.data.points.indexOf(metrics.max) + 1;
    return {...capture, metrics, peakRow, pass: metrics.rate <= allowed};
  }) : [];
  results.hidden = !active.length;
  download.disabled = !active.length;
  if (!active.length) {
    view = null;
    summary.textContent = valid ? 'Load a capture to see its frame times.' : 'Enter a valid budget to see results.';
    return;
  }
  const [first, second] = active;
  const differences = second ? {
    p95: formatDelta(second.metrics.p95 - first.metrics.p95, formatMs),
    rate: formatDelta(second.metrics.rate - first.metrics.rate, value => value > 0 && value < 0.01 ? '<0.01' : number.format(value), ' pp'),
  } : null;
  const verdict = second
    ? `${second.label} ${second.pass ? 'met' : 'missed'} the guardrail. Compared with the baseline, p95 changed by ${differences.p95} and the over-budget share by ${differences.rate}.`
    : `${first.label} ${first.pass ? 'met' : 'missed'} the guardrail.`;
  summary.textContent = verdict;
  scorecards.replaceChildren(...active.map(createCard));
  legend.replaceChildren(...active.map(capture => {
    const entry = node('span');
    const swatch = node('i');
    swatch.style.background = capture.color;
    entry.append(swatch, `${capture.key} · ${capture.label}`);
    return entry;
  }));
  const budget = node('span', '', 'budget-line');
  budget.append(node('i'), 'Budget');
  legend.append(budget);
  chartDescription.textContent = `The x-axis shows the order of the frame rows. Long captures use the maximum duration in each bucket to retain spikes. The dashed line shows the ${formatMs(1000 / fps)} budget.`;
  view = {active, fps, allowed, budget: 1000 / fps, verdict};
  draw();
}

function draw() {
  if (!view || results.hidden) return;
  const bounds = timeline.getBoundingClientRect();
  const width = bounds.width;
  const height = bounds.height;
  if (!width || !height) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  timeline.width = Math.round(width * ratio);
  timeline.height = Math.round(height * ratio);
  const pen = timeline.getContext('2d');
  if (!pen) return;
  pen.scale(ratio, ratio);
  const {active, budget} = view;
  const rowCount = Math.max(...active.map(capture => capture.data.points.length));
  const topMs = Math.max(budget, ...active.map(capture => capture.metrics.max));
  const left = 54;
  const right = width - 11;
  const top = 10;
  const floor = height - 25;
  const plotWidth = right - left;
  const y = value => floor - (value / topMs) * (floor - top);
  pen.font = '11px system-ui, sans-serif';
  pen.textAlign = 'right';
  pen.textBaseline = 'middle';
  for (let index = 0; index <= 4; index++) {
    const time = topMs * (index / 4);
    const row = y(time);
    pen.strokeStyle = '#37453a';
    pen.beginPath();
    pen.moveTo(left, row);
    pen.lineTo(right, row);
    pen.stroke();
    pen.fillStyle = '#aebdb1';
    const formatted = time >= 1e6 ? time.toExponential(1) : number.format(time);
    pen.fillText(`${formatted} ms`, left - 6, row);
  }
  pen.fillStyle = '#aebdb1';
  pen.textAlign = 'left';
  pen.fillText('Frame 1', left, height - 8);
  if (rowCount > 1) {
    pen.textAlign = 'right';
    pen.fillText(`Frame ${number.format(rowCount)}`, right, height - 8);
  }
  const bucketSize = Math.max(1, Math.ceil(rowCount / Math.max(1, plotWidth)));
  const x = position => left + position / Math.max(1, rowCount - 1) * plotWidth;
  for (const capture of active) {
    const {points} = capture.data;
    pen.strokeStyle = capture.color;
    pen.fillStyle = capture.color;
    pen.lineWidth = 1.6;
    pen.beginPath();
    let connected = false;
    for (let start = 0; start < points.length; start += bucketSize) {
      let max = 0;
      let peak = start;
      for (let index = start; index < Math.min(points.length, start + bucketSize); index++) {
        if (points[index] > max) {
          max = points[index];
          peak = index;
        }
      }
      if (!max) {
        connected = false;
        continue;
      }
      if (connected) pen.lineTo(x(peak), y(max));
      else {
        pen.moveTo(x(peak), y(max));
        pen.fillRect(x(peak) - 1, y(max) - 1, 2, 2);
      }
      connected = true;
    }
    pen.stroke();
  }
  pen.lineWidth = 1;
  pen.setLineDash([5, 5]);
  pen.strokeStyle = '#f4f4e9';
  pen.beginPath();
  pen.moveTo(left, y(budget));
  pen.lineTo(right, y(budget));
  pen.stroke();
}

function markdownText(text) {
  return text.replace(/[\r\n]+/g, ' ').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/[\\`*_[\]|]/g, '\\$&');
}

function makeReport({active, fps, allowed, budget, verdict}) {
  const columns = ['Capture', 'File', 'Column', 'Unit', 'Frames', 'Skipped', 'p50', 'p95', 'p99', 'Peak', 'Over budget', 'Guardrail'];
  const rows = active.map(({label, name, table, column, unit, metrics, data, peakRow, pass}) => {
    return [label, name, table.columns[Number(column.value)], unit.value, metrics.count, data.skipped,
      formatMs(metrics.p50), formatMs(metrics.p95), formatMs(metrics.p99), `${formatMs(metrics.max)} at frame row ${peakRow}`,
      `${metrics.over}/${metrics.count} (${formatRate(metrics.rate)})`, pass ? 'Met' : 'Missed'];
  });
  const table = [columns, columns.map(() => '---'), ...rows].map(row => `| ${row.map(value => markdownText(String(value))).join(' | ')} |`);
  const final = active.at(-1);
  const test = context.value.trim();
  const followUp = final.pass
    ? 'Repeat the capture on the same route before treating the result as reproducible.'
    : 'Inspect spikes in the original profiler and repeat the same route after a targeted change.';
  return [
    '# Frame Budget', '',
    `- **Target** ${fps} FPS (${formatMs(budget)} per frame)`,
    `- **Guardrail** At most ${allowed}% of frames over the target`,
    `- **Test context** ${test ? markdownText(test) : 'Not recorded'}`, '',
    '## Result', '', markdownText(verdict), '', ...table, '',
    '## Follow-up', '', followUp, '',
    '## Method', '',
    '- Measurements come from the selected duration column, converted into milliseconds. Invalid, zero and negative values are excluded.',
    '- A frame is over budget when its duration exceeds 1000 ÷ target FPS. Guardrail checks use the unrounded rate.',
    '- Percentiles use nearest rank. With small samples, p99 may be the maximum.',
    '- Compare the same route, hardware, settings and timing metric. Frame counts can differ. CPU, GPU and presentation durations are different measurements.', '',
  ].join('\n');
}

captures.forEach(setupCapture);
target.addEventListener('input', updateResults);
guardrail.addEventListener('input', updateResults);
new ResizeObserver(draw).observe(timeline);

document.querySelector('#try-sample').addEventListener('click', () => {
  const samples = demoCaptures();
  target.value = '60';
  guardrail.value = '5';
  context.value = 'Synthetic demo · 720 generated frames per capture';
  captures.forEach((capture, index) => {
    resetCapture(capture);
    loadCapture(capture, samples[index]);
  });
});

download.addEventListener('click', () => {
  if (!view) return;
  const url = URL.createObjectURL(new Blob([makeReport(view)], {type: 'text/markdown;charset=utf-8'}));
  const link = node('a');
  link.href = url;
  link.download = 'frame-budget.md';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

updateResults();
