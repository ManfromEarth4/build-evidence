import { baselineVideo, revisedVideo } from '../assets/demo-videos.js';

const byId = (id) => document.getElementById(id);
const videos = { X: byId('video-x'), Y: byId('video-y') };
const variants = ['Baseline', 'Revision'];
const markers = [...document.querySelectorAll('.marker')];
const setupForm = byId('setup-form');
const reviewForm = byId('review-form');
const vote = byId('vote-fields');
let active;

const demo = {
  question: 'Which clip makes the exit easier to notice?',
  context: 'Original synthetic demo. Same six-second route in both clips. The revision adds a marker and a brighter door cue at 00:02.',
  sources: [
    { url: baselineVideo, name: 'demo-baseline.mp4' },
    { url: revisedVideo, name: 'demo-revision.mp4' },
  ],
};

function clipTime(seconds) {
  const hundredths = Math.floor(Math.max(0, seconds) * 100);
  const minutes = Math.floor(hundredths / 6000);
  const remainder = String(Math.floor(hundredths / 100) % 60).padStart(2, '0');
  return `${String(minutes).padStart(2, '0')}:${remainder}.${String(hundredths % 100).padStart(2, '0')}`;
}

function releaseSources() {
  for (const video of Object.values(videos)) {
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
  for (const source of active?.sources ?? []) {
    if (source.file) URL.revokeObjectURL(source.url);
  }
}

function showSetup(message) {
  releaseSources();
  active = undefined;
  byId('review').hidden = true;
  byId('setup').hidden = false;
  byId('setup-error').textContent = message ?? '';
  byId('setup-error').hidden = !message;
  byId('question').focus();
}

function resetTrialUI() {
  reviewForm.reset();
  vote.disabled = true;
  markers.forEach((button) => { button.disabled = true; });
  byId('marker').textContent = 'No timestamp marked.';
  byId('clear-marker').hidden = true;
  byId('result').hidden = true;
  reviewForm.hidden = false;
  byId('media-status').classList.remove('clip-error');
  byId('media-status').textContent = 'Opening clips…';
  byId('export-status').textContent = '';
  byId('reveal').hidden = false;
  for (const id of ['download', 'copy', 'again']) byId(id).hidden = true;
}

function startReview(config) {
  releaseSources();
  const bit = crypto.getRandomValues(new Uint8Array(1))[0] & 1;
  const sources = config.sources.map((source) => ({
    ...source,
    url: source.file ? URL.createObjectURL(source.file) : source.url,
  }));
  active = { ...config, sources, order: { X: bit, Y: 1 - bit }, ready: new Set(), played: new Set() };
  resetTrialUI();
  byId('setup').hidden = true;
  byId('review').hidden = false;
  byId('review-title').textContent = config.question;
  for (const key of Object.keys(videos)) videos[key].src = sources[active.order[key]].url;
  byId('review-title').focus();
}

function updateMediaStatus() {
  if (!active || active.result || active.failed) return;
  if (active.ready.size < 2) return;
  const durationGap = Math.abs(videos.X.duration - videos.Y.duration);
  const durationNote = durationGap >= 0.5 ? ' The clips have different lengths. Compare the same moment in each.' : '';
  const bothPlayed = active.played.size === 2;
  byId('media-status').textContent = (bothPlayed ? 'Both clips opened and played.' : 'Clips ready. Play X and Y to unlock voting.') + durationNote;
  vote.disabled = !bothPlayed;
}

function matchesActiveSource(key) {
  if (!active) return false;
  return videos[key].src === new URL(active.sources[active.order[key]].url, document.baseURI).href;
}

function failMedia(key) {
  if (!matchesActiveSource(key) || active.result) return;
  active.failed = true;
  vote.disabled = true;
  markers.forEach((button) => { button.disabled = true; });
  byId('media-status').classList.add('clip-error');
  byId('media-status').textContent = `Clip ${key} could not play. Go back and choose an H.264 MP4 or a WebM supported by this browser.`;
}

for (const [key, video] of Object.entries(videos)) {
  video.addEventListener('loadedmetadata', () => {
    if (!matchesActiveSource(key)) return;
    if (!Number.isFinite(video.duration) || video.duration <= 0 || !video.videoWidth) {
      failMedia(key);
      return;
    }
    active.ready.add(key);
    updateMediaStatus();
  });
  video.addEventListener('playing', () => {
    if (!matchesActiveSource(key) || active.failed) return;
    for (const other of Object.values(videos)) if (other !== video) other.pause();
    active.played.add(key);
    markers.find((button) => button.dataset.clip === key).disabled = Boolean(active.result);
    updateMediaStatus();
  });
  video.addEventListener('error', () => { if (video.error) failMedia(key); });
}

for (const button of markers) {
  button.addEventListener('click', () => {
    if (!active || active.result || active.failed) return;
    const key = button.dataset.clip;
    active.marker = { key, seconds: videos[key].currentTime };
    byId('marker').textContent = `Marked clip ${key} at ${clipTime(active.marker.seconds)}.`;
    byId('clear-marker').hidden = false;
  });
}

byId('clear-marker').addEventListener('click', () => {
  const key = active.marker.key;
  active.marker = undefined;
  byId('marker').textContent = 'No timestamp marked.';
  byId('clear-marker').hidden = true;
  markers.find((button) => button.dataset.clip === key).focus();
});

setupForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const question = byId('question').value.trim();
  if (!question) {
    byId('setup-error').textContent = 'Enter a review question.';
    byId('setup-error').hidden = false;
    byId('question').focus();
    return;
  }
  const files = ['baseline', 'revision'].map((id) => byId(id).files[0]);
  if (files.some((file) => !file)) return;
  startReview({
    question,
    context: byId('context').value.trim(),
    sources: files.map((file) => ({ file, name: file.name })),
    isDemo: false,
  });
});

byId('demo').addEventListener('click', () => startReview({ ...demo, isDemo: true }));
byId('back').addEventListener('click', () => showSetup());

reviewForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!active || active.result || vote.disabled) return;
  const choice = new FormData(reviewForm).get('choice');
  if (!['X', 'Y', 'tie'].includes(choice)) return;
  active.result = { choice, observation: byId('observation').value.trim(), date: new Date().toISOString() };
  for (const video of Object.values(videos)) video.pause();
  markers.forEach((button) => { button.disabled = true; });
  byId('clear-marker').hidden = true;
  reviewForm.hidden = true;
  byId('result').hidden = false;
  byId('result-title').textContent = 'Verdict locked';
  byId('result-summary').textContent = choice === 'tie' ? 'No clear preference.' : `Reviewer chose Clip ${choice}.`;
  byId('result-title').focus();
});

byId('reveal').addEventListener('click', () => {
  active.revealed = true;
  const { choice } = active.result;
  const outcome = choice === 'tie' ? 'No clear preference.' : `Reviewer chose Clip ${choice} (${variants[active.order[choice]].toLowerCase()}).`;
  byId('result-title').textContent = 'Variants revealed';
  byId('result-summary').textContent = `${outcome} Clip X was ${variants[active.order.X].toLowerCase()}. Clip Y was ${variants[active.order.Y].toLowerCase()}.`;
  byId('reveal').hidden = true;
  for (const id of ['download', 'copy', 'again']) byId(id).hidden = false;
  byId('result-title').focus();
});

byId('again').addEventListener('click', () => {
  const { question, context, sources, isDemo } = active;
  startReview({ question, context, sources, isDemo });
});

function quoted(text) {
  return text.split(/\r?\n/).map((line) => `> ${line.replace(/[\\`*_{}\[\]<>#|!~]/g, '\\$&')}`).join('\n');
}

function makeReport() {
  const { question, context, isDemo, sources, order, marker, result } = active;
  const choice = result.choice === 'tie' ? 'No clear preference' : `Clip ${result.choice} (${variants[order[result.choice]]})`;
  return [
    '# Clip Verdict', '',
    `- Reviewed at ${result.date}`,
    `- Source: ${isDemo ? 'Synthetic demo' : 'Local gameplay clips'}`,
    `- Verdict (1 reviewer): ${choice}`, '',
    '## Question', quoted(question), '',
    '## Observation', result.observation ? quoted(result.observation) : 'No observation entered.',
    marker ? `\nTimestamp: Clip ${marker.key} at ${clipTime(marker.seconds)} (relative to this file).` : '', '',
    '## Variant reveal',
    ...Object.entries(order).map(([key, index]) => `\n**Clip ${key}** · ${variants[index]} · ${clipTime(videos[key].duration)}\n${quoted(sources[index].name)}`), '',
    ...(context ? ['## Capture context', quoted(context), ''] : []),
    '## Method', 'One reviewer. The page hid the variant names and randomized their placement. The vote was locked before the mapping was revealed. This records perception of the clips. Interaction and input feel require a playable test.', '',
  ].join('\n');
}

byId('download').addEventListener('click', () => {
  if (!active?.revealed) return;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([makeReport()], { type: 'text/markdown;charset=utf-8' }));
  link.download = 'clip-verdict.md';
  document.body.append(link);
  link.click();
  link.remove();
  const url = link.href;
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  byId('export-status').textContent = 'Markdown downloaded.';
});

byId('copy').addEventListener('click', async () => {
  if (!active?.revealed) return;
  try {
    await navigator.clipboard.writeText(makeReport());
    byId('export-status').textContent = 'Markdown copied.';
  } catch {
    byId('export-status').textContent = 'Clipboard unavailable. Use the Markdown download.';
  }
});

if (new URLSearchParams(location.search).get('demo') === '1') startReview({ ...demo, isDemo: true });
