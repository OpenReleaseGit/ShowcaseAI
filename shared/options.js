// Everything a person can choose about a video, in one place: the app draws it, the AI reads it, the editor obeys it.
export const STYLES = {
  professional: {
    name: 'Professional', line: 'Calm, precise, product-led',
    voice: 'Someone who uses this app every day, showing it to a colleague they respect. Calm, exact, warm. Says why before what. No hype.',
    act: 'Speak like a calm, experienced person showing a colleague something they genuinely like. Warm, unhurried, natural ups and downs, small pauses before what matters. The same voice, mood and pace all the way through.',
    zoom: 1.7, pace: 1, enter: 0.6, title: 'rise',
  },
  youtube: {
    name: 'YouTube', line: 'Upbeat host, quick cuts',
    voice: 'A host people come back for. Talks to one viewer, as "you" and "I", the way you tell a friend about something odd you just found. Curious, quick, a little dry. Sets things up, holds back the answer, lets the screen deliver it, and then reacts in three words. Has opinions and admits it when something is only half as good. Short sentences next to long ones. Never says "hey guys", never asks to like or subscribe, never sells.',
    act: 'Speak like a host telling a friend about something odd they just found: lively, curious, amused, real emphasis on the words that matter, quicker when things move, a small held breath before a result, and an honest smile when it works. The same voice and energy all the way through.',
    zoom: 2, pace: 1.12, enter: 0.42, title: 'punch',
  },
  short: {
    name: 'Short', line: 'Made for the phone: close, quick, never still',
    voice: 'Someone who grabs your sleeve because of one odd thing they just saw on a screen. Talks to one person, as "you" and "I". Starts in the middle of the thought. Very short sentences, most under nine words, each one a reason to hear the next. Dry, quick, amused. Reacts in one or two words. Never greets, never explains what a video is about, never asks for anything.',
    act: 'Speak like someone telling a friend one surprising thing in passing: quick, close, amused, no pauses between thoughts except one small held breath right before the surprise. The same voice and energy from the first word to the last.',
    zoom: 2.6, pace: 1.6, enter: 0.2, title: 'punch', short: true,
  },
  launch: {
    name: 'Launch trailer', line: 'Few words, big moments',
    voice: 'A launch film. Very few words. One idea per line, most lines under nine words. Let the picture do the work.',
    act: 'Speak like the voice of a launch film: confident, close, sparing, with room around every line. The same voice all the way through.',
    zoom: 2.1, pace: 1.18, enter: 0.38, title: 'wide',
  },
  tutorial: {
    name: 'Tutorial', line: 'Step by step, unhurried',
    voice: 'A patient teacher. Says where to click and what happens, in order. Names controls by the exact words on screen, and says what each step is for.',
    act: 'Speak like a patient teacher sitting next to the viewer: clear, friendly, steady. The same voice and pace all the way through.',
    zoom: 1.8, pace: 0.94, enter: 0.6, title: 'rise',
  },
};

// What a short is, for whoever plans, writes or judges one.
export const SHORT = `This is a SHORT: vertical, watched on a phone, in the hand, with a thumb already on the next one. It is not a small version of a longer film.
- One surprise and nothing else. If it takes two sentences to say what the film is about, it is two films.
- The first second is the surprise itself, on screen and in words. No situation, no name, no "so I found this app".
- Something changes on screen every one or two seconds. A scene in which somebody only looks at something is not a scene.
- Every line is under ten words, and most are under seven. Half of what one wants to explain is left out, and the picture says it.
- The turn comes past the middle, and the film stops the moment it has landed. No summing up, no advice, no goodbye.
- It runs in a loop: the last words lead straight back into the first ones, so that somebody sees it twice before noticing.`;

// What the video is for. It changes what the AI plans, not how it looks.
export const INTENTS = {
  full: { name: 'Full app demo', line: 'A tour of what the app does, start to finish', hint: 'Anything the tour must cover, and the story it should tell' },
  feature: { name: 'Feature demo', line: 'One feature, shown in depth', hint: 'Which feature, and what a viewer should be able to do after watching' },
};

// ---------- Where the video goes ----------
export const ASPECTS = { '16:9': [16, 9], '9:16': [9, 16], '1:1': [1, 1], '4:5': [4, 5] };
// The short side of the picture, in pixels.
export const QUALITIES = { 720: '720p', 1080: '1080p', 1440: '1440p', 2160: '4K' };
export const RATES = [24, 30, 60];
export const LENGTH = { min: 10, max: 600 };
// A few lengths to pick from. Any whole number of seconds between LENGTH.min and LENGTH.max is allowed.
export const LENGTHS = { 15: '15 sec', 30: '30 sec', 45: '45 sec', 60: '1 min', 90: '90 sec', 120: '2 min', 180: '3 min', 300: '5 min' };
// most: the longest the platform accepts, in seconds. safe: the part of a tall frame the platform's own buttons cover.
export const PRESETS = {
  youtube: { name: 'YouTube video', line: '16:9 landscape', aspect: '16:9', size: 1080, fps: 60, length: 120 },
  'youtube-short': { name: 'YouTube Short', line: '9:16 vertical, up to 3 min', aspect: '9:16', size: 1080, fps: 60, length: 35, most: 180, short: true },
  'instagram-reel': { name: 'Instagram Reel', line: '9:16 vertical, up to 3 min', aspect: '9:16', size: 1080, fps: 30, length: 30, most: 180, short: true },
  'instagram-feed': { name: 'Instagram feed video', line: '4:5 portrait', aspect: '4:5', size: 1080, fps: 30, length: 45, most: 3600 },
  tiktok: { name: 'TikTok', line: '9:16 vertical', aspect: '9:16', size: 1080, fps: 30, length: 30, most: 600, short: true },
  linkedin: { name: 'LinkedIn', line: '1:1 square feed video', aspect: '1:1', size: 1080, fps: 30, length: 60, most: 600 },
  x: { name: 'X post', line: '16:9, up to 2:20', aspect: '16:9', size: 1080, fps: 30, length: 45, most: 140 },
  custom: { name: 'Custom', line: 'Set every value yourself' },
};
// A film for a phone is a film of its own kind: its style and the look of its captions come with it, and go with it again.
export const PHONE = { capStyle: 'pop', capPos: 'middle', capSize: 'l' }, USUAL = { capStyle: 'box', capPos: 'bottom', capSize: 'm' };
export const isShort = (b) => !!STYLES[b?.style]?.short;
export const styled = (style, was = {}) => ({ style, ...(isShort({ style }) === isShort(was) ? {} : isShort({ style }) ? PHONE : USUAL) });
export const presetOf = (id, was = {}) => { const { aspect, size, fps, length, short } = PRESETS[id] || {}; return aspect ? { preset: id, aspect, size, fps, length, ...(short ? styled('short', was) : isShort(was) ? styled('youtube', was) : {}) } : { preset: 'custom' }; };
// True when the four values still are what the preset set.
export const matches = (b) => { const p = PRESETS[b.preset]; return !!p?.aspect && p.aspect === b.aspect && p.size === b.size && p.fps === b.fps && p.length === b.length; };
// The picture in pixels. Both sides are even, as video encoders want.
export function frameSize(aspect = '16:9', size = 1080) {
  const [a, b] = ASPECTS[aspect] || ASPECTS['16:9'], even = (n) => Math.round(n / 2) * 2;
  return a >= b ? [even((size * a) / b), size] : [size, even((size * b) / a)];
}

// ---------- The window the app is filmed in ----------
export const VIEWPORTS = {
  auto: { name: 'Match the video', line: 'Wide for landscape, tall for vertical' },
  desktop: { name: 'Desktop', line: '1440 × 810', size: [1440, 810] },
  tablet: { name: 'Tablet', line: '820 × 1180', size: [820, 1180] },
  mobile: { name: 'Phone', line: '430 × 860', size: [430, 860] },
};
const FIT = { '16:9': [1440, 810], '1:1': [1080, 960], '4:5': [960, 1100], '9:16': [820, 1280] };
export const viewportOf = (b) => VIEWPORTS[b.viewport]?.size || FIT[b.aspect] || FIT['16:9'];

// ---------- Look ----------
export const TRANSITIONS = { auto: 'Auto', rise: 'Rise', fade: 'Fade', slide: 'Slide', zoom: 'Zoom', cut: 'Hard cut' };
export const CAPTION_STYLES = { box: 'Boxed', outline: 'Outlined', pop: 'Highlight', minimal: 'Minimal' };
export const CAPTION_SPOTS = { top: 'Top', middle: 'Middle', bottom: 'Bottom' };
export const SCALES = { s: 0.8, m: 1, l: 1.3, xl: 1.65 };
export const SCALE_NAMES = { s: 'S', m: 'M', l: 'L', xl: 'XL' };
// stops: colours of a gradient, top left to bottom right. Without stops the backdrop is made by the code named in kind.
export const BACKDROPS = {
  auto: { name: 'App colour', kind: 'auto' },
  midnight: { name: 'Midnight', stops: ['#0b1026', '#1c2a6b', '#3b2a7a'] },
  aurora: { name: 'Aurora', stops: ['#0b3b3a', '#136f63', '#5a3fc0'] },
  sunset: { name: 'Sunset', stops: ['#ff8a3d', '#e8486a', '#6a2c91'] },
  ocean: { name: 'Ocean', stops: ['#0a2a4a', '#0f5d8c', '#28a7c7'] },
  graphite: { name: 'Graphite', stops: ['#16181d', '#2a2e37', '#1b1d23'] },
  paper: { name: 'Paper', stops: ['#f4f1ea', '#e6e1d6', '#d9d3c5'] },
  solid: { name: 'One colour', kind: 'solid' },
  gradient: { name: 'Two colours', kind: 'gradient' },
  image: { name: 'Your picture', kind: 'image' },
};
export const FRAMES = { none: 'No frame', window: 'Window bar', browser: 'Browser bar' };
export const CURSORS = { arrow: 'Dark arrow', light: 'Light arrow', dot: 'Touch dot', none: 'Hidden' };
export const CLICK_STYLES = { ring: 'Ring', pulse: 'Pulse', target: 'Target' };
// How fast the AI types while it is filmed, as a share of the natural speed.
export const TYPING = { slow: ['Slow', 1.7], natural: ['Natural', 1], fast: ['Fast', 0.45] };

// What plays under the narrator. All of it is made by the app itself, so it is free to use anywhere.
// auto: whatever fits the idea of the film.
export const MUSIC = { auto: 'Fits the story', none: 'No music', calm: 'Calm', focus: 'Focus', bright: 'Bright', drive: 'Drive', own: 'Your file' };

export const DEFAULTS = {
  // About the app
  context: '', audience: '', must: '', skip: '', signin: '', docs: '',
  // The video
  intent: 'full', story: '', outline: [], files: [], style: 'youtube',
  // Where it goes
  preset: 'youtube', aspect: '16:9', size: 1080, fps: 60, length: 60,
  // Camera
  follow: true, zoom: true, intensity: 50, transition: 'auto',
  // Captions
  captions: true, capStyle: 'box', capPos: 'bottom', capSize: 'm',
  // The virtual desktop
  bg: 'auto', bgColor: '#1d2b53', bgColor2: '#7a4cff', bgImage: '', frame: 'none',
  // Pointer and keys
  cursor: 'arrow', cursorSize: 'm', halo: false, clickFx: true, clickStyle: 'ring', fxColor: '#ff4d3d', keyFx: true, typing: 'natural', clicks: true, keySound: false,
  // Music, and how loud it is
  music: 'auto', musicVol: 50, sounds: true, musicFile: '', musicName: '',
  // Before filming
  viewport: 'auto',
  ask: true, // stop for a yes at every step a person would want to look at: the commands, the storyboard, the cut
  own: false, // use the person's own profile of a program instead of a fresh one
  vm: false, // run the app in a virtual machine instead of on this Windows
  remap: false, // explore the app again even when it is known
  setup: false, // let the person use the app first, to sign in or enter keys
};
// What is remembered from one video to the next. Never what was said about one particular app.
export const STICKY = ['style', 'preset', 'aspect', 'size', 'fps', 'length', 'follow', 'zoom', 'intensity', 'transition', 'captions', 'capStyle', 'capPos', 'capSize', 'bg', 'bgColor', 'bgColor2', 'frame', 'cursor', 'cursorSize', 'halo', 'clickFx', 'clickStyle', 'fxColor', 'keyFx', 'typing', 'clicks', 'keySound', 'music', 'musicVol', 'sounds', 'viewport', 'ask'];
export const sticky = (b) => Object.fromEntries(STICKY.filter((k) => b[k] !== undefined && !(k === 'music' && b[k] === 'own')).map((k) => [k, b[k]]));
// What was remembered before sounds and fitting music existed still says "none" where nobody chose that.
export const recall = (b = {}) => (b.sounds === undefined ? Object.fromEntries(Object.entries(b).filter(([k, v]) => !(k === 'music' && v === 'none') && !(k === 'style' && v === 'professional'))) : b);
export const tuneOf = (b, idea) => (b.music === 'auto' ? idea?.tune || 'focus' : b.music);
// Choices that only count while filming: changing them later means filming again.
export const SHOOT_KEYS = ['viewport', 'typing', 'aspect'];

const HEX = /^#[0-9a-f]{6}$/i, FILE = /^[0-9a-f]{12}\.(jpg|png|webp)$/, GIVEN = /^[0-9a-f]{12}\.(jpg|png|webp|txt)$/;
export const OUTLINE_MOST = 20, FILES_MOST = 10;
// What a person pressed on the pictures of the index, one after the other. It is carried out exactly like that.
export const PRESSES_MOST = 40, PRESS = { click: 'Click', double: 'Double-click', right: 'Right-click', type: 'Type', choose: 'Choose', press: 'Press key', hover: 'Point at', scroll: 'Scroll', show: 'Talk about', wait: 'Wait for' };
export function cleanPresses(list) {
  const text = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  return (Array.isArray(list) ? list : []).slice(0, PRESSES_MOST).map((m) => ({ do: Object.hasOwn(PRESS, m?.do) ? m.do : '', ...(text(m?.on, 120) ? { on: text(m.on, 120) } : {}), ...(m?.text != null ? { text: String(m.text).slice(0, 600) } : {}), ...(text(m?.key, 40) ? { key: text(m.key, 40) } : {}), ...(text(m?.for, 80) ? { for: text(m.for, 80) } : {}), ...(+m?.by ? { by: +m.by } : {}), ...(m?.enter ? { enter: true } : {}), ...(/^S\d{1,5}$/.test(m?.at || '') ? { at: m.at } : {}), label: text(m?.label, 90) })).filter((m) => m.do && (m.on || (m.do === 'press' && m.key) || (m.do === 'wait' && m.for) || m.do === 'scroll'));
}
// The steps of the instructions: what to show, in order. Each is a sentence and, if the person gave one, a page of the app's
// index and a picture.
export function cleanOutline(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 200).map((s) => ({ text: String(s?.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 800), ...(/^S\d{1,5}$/.test(s?.page?.id || '') ? { page: { id: s.page.id, name: String(s.page.name || '').slice(0, 60) } } : {}), ...(FILE.test(s?.image || '') ? { image: s.image } : {}), ...(cleanPresses(s?.moves).length ? { moves: cleanPresses(s.moves) } : {}) })).filter((s) => s.text || s.image || s.page || s.moves).slice(0, OUTLINE_MOST);
}
// What the person uploaded with the instructions: pictures, and notes as plain text.
export const cleanFiles = (list) => (Array.isArray(list) ? list : []).filter((f) => GIVEN.test(f?.file || '')).slice(0, FILES_MOST).map((f) => ({ file: f.file, name: String(f.name || 'File').replace(/[\r\n]+/g, ' ').slice(0, 80) }));

export function cleanBrief(b = {}) {
  const text = (v, n) => String(v ?? '').slice(0, n), out = { ...DEFAULTS, outline: [], files: [] }, pick = (k, from) => { if (Object.hasOwn(from, b[k])) out[k] = b[k]; };
  for (const [k, n] of [['context', 8000], ['audience', 400], ['must', 2000], ['skip', 1200], ['signin', 1000], ['story', 12000], ['docs', 1200]]) if (b[k] != null) out[k] = text(b[k], n);
  if (b.outline != null) out.outline = cleanOutline(b.outline);
  if (b.files != null) out.files = cleanFiles(b.files);
  pick('style', STYLES); pick('intent', INTENTS); pick('preset', PRESETS); pick('aspect', ASPECTS); pick('viewport', VIEWPORTS);
  pick('transition', TRANSITIONS); pick('capStyle', CAPTION_STYLES); pick('capPos', CAPTION_SPOTS); pick('capSize', SCALES); pick('cursorSize', SCALES);
  pick('bg', BACKDROPS); pick('frame', FRAMES); pick('cursor', CURSORS); pick('clickStyle', CLICK_STYLES); pick('typing', TYPING); pick('music', MUSIC);
  if (QUALITIES[b.size]) out.size = +b.size;
  if (RATES.includes(+b.fps)) out.fps = +b.fps;
  if (Number.isFinite(+b.length) && b.length !== '' && b.length != null) out.length = Math.round(Math.min(LENGTH.max, Math.max(LENGTH.min, +b.length)));
  if (Number.isFinite(+b.intensity) && b.intensity !== '' && b.intensity != null) out.intensity = Math.round(Math.min(100, Math.max(0, +b.intensity)));
  if (Number.isFinite(+b.musicVol) && b.musicVol !== '' && b.musicVol != null) out.musicVol = Math.round(Math.min(100, Math.max(0, +b.musicVol)));
  if (/^[0-9a-f]{12}\.mp3$/.test(b.musicFile || '')) { out.musicFile = b.musicFile; out.musicName = text(b.musicName, 60); }
  for (const k of ['bgColor', 'bgColor2', 'fxColor']) if (HEX.test(b[k] || '')) out[k] = b[k].toLowerCase();
  if (FILE.test(b.bgImage || '')) out.bgImage = b.bgImage;
  for (const k of ['captions', 'clicks', 'ask', 'follow', 'zoom', 'halo', 'clickFx', 'keyFx', 'keySound', 'sounds', 'setup', 'own', 'vm', 'remap']) if (typeof b[k] === 'boolean') out[k] = b[k];
  return out;
}

// How many scenes fit: each one long enough to get somewhere, and none so long that it drags. A scene of a longer film
// takes about 26 seconds. And how many words may be said over them.
export const SCENES_MOST = 30;
export const scenesFor = (sec, style) => (isShort({ style }) ? (sec <= 20 ? 2 : sec <= 45 ? 3 : 4) : sec <= 20 ? 2 : sec <= 50 ? 3 : sec <= 85 ? 4 : Math.min(24, Math.max(5, Math.round(sec / 26))));
// How many seconds a scene will take in the film, going by what is done in it and by what there is to say meanwhile. It is
// an estimate. The person, or the plan, can set a time of its own (secs).
const TAKES = { click: 5.5, double: 5.5, right: 5, choose: 5.5, press: 4, hover: 3.5, scroll: 4, show: 6, wait: 8, drag: 6 }, PACE = { launch: 0.75, short: 0.5, tutorial: 1.15 };
export const roughly = (s, style) => Math.max(3, Math.round((3 + (s?.moves?.length ? s.moves.reduce((n, m) => n + (m.do === 'type' ? 5 + Math.min(7, String(m.text || '').length * 0.06) : TAKES[m.do] || 5), 0) : 9)) * (PACE[style] || 1)));
export const secsOf = (s, style) => (+s?.secs > 0 ? +s.secs : roughly(s, style));
export const filmSecs = (scenes, style) => scenes.reduce((n, s) => n + (s.off ? 0 : secsOf(s, style)), 0);
export const wordsFor = (sec, style = 'professional') => Math.round(sec * (style === 'launch' ? 1.3 : style === 'tutorial' ? 2 : style === 'short' ? 2.6 : style === 'youtube' ? 2.35 : 2.15));

// The road from an address to a film, in the words the app shows.
// Who does what. Every job can have an AI of its own; left alone, each gets the best one that is connected.
export const JOBS = [
  ['setup', 'Engineer', 'Reads the code, installs what is missing and gets the app running'],
  ['map', 'Guide', 'Labels the pages of the index and keeps the written site map up to date'],
  ['muse', 'Head writer', 'Finds the idea worth watching, sharpens the words and judges the finished cut as a viewer'],
  ['direct', 'Director', 'Learns how the app is used, writes the storyboard and looks over the footage'],
  ['drive', 'Driver', 'Looks at the screen, plans a few steps ahead and uses the app'],
  ['write', 'Writer', 'Writes the narration, checks it against the footage and writes the title and description'],
];
export const STAGES = [
  ['read', 'Read'], ['start', 'Start'], ['explore', 'Explore'], ['plan', 'Plan'], ['shoot', 'Record'], ['write', 'Write'], ['voice', 'Voice'], ['check', 'Check'], ['render', 'Render'],
];

// The same road as a person sees it: six places to work in, and which steps happen in each.
export const PHASES = [
  ['source', 'Source', ['read', 'start']], ['explore', 'Explore', ['explore']], ['story', 'Storyboard', ['plan']], ['record', 'Record', ['shoot']], ['edit', 'Edit', ['write', 'voice', 'check']], ['deliver', 'Deliver', ['render']],
];
export const phaseOf = (stage) => PHASES.find((x) => x[2].includes(stage))?.[0] || 'source';

const K = (id, name, note) => ({ id: `kokoro:${id}`, name, note, model: 'kokoro' });
const Q = (id, name, note) => ({ id: `qwen_custom_voice:${id}`, name, note, model: 'qwen-custom-voice-1.7B' });
export const VOICES = [
  K('am_michael', 'Michael', 'American man'), K('af_heart', 'Heart', 'American woman'), K('bm_george', 'George', 'British man'), K('bf_emma', 'Emma', 'British woman'),
  K('am_fenrir', 'Fenrir', 'American man'), K('af_bella', 'Bella', 'American woman'), K('am_puck', 'Puck', 'American man'), K('af_nicole', 'Nicole', 'American woman, soft'),
  K('bm_fable', 'Fable', 'British man'), K('bf_isabella', 'Isabella', 'British woman'), K('am_onyx', 'Onyx', 'American man, deep'), K('af_sarah', 'Sarah', 'American woman'),
  Q('Ryan', 'Ryan', 'Expressive man, slower to make'), Q('Aiden', 'Aiden', 'Sunny American man, slower to make'),
];
