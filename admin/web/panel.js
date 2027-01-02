'use strict';
const node = (id) => document.getElementById(id);
const ru = navigator.language.toLowerCase().split('-')[0] === 'ru';
const local = (r, e) => (ru ? r : e);
const locale = local('ru-RU', 'en-US');
document.documentElement.lang = local('ru', 'en');
for (const el of document.querySelectorAll('[data-en]')) {
  const label = Array.from(el.childNodes).find((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
  label.textContent = local(label.textContent, el.dataset.en);
}
document.querySelector('nav').setAttribute('aria-label', local('Панель', 'Dashboard'));
node('theme').setAttribute('aria-label', local('Тёмная тема', 'Dark mode'));
const clock = new Intl.DateTimeFormat(locale, {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  timeZone: 'Europe/Moscow',
});
const noData = local('Нет данных', 'No data');
const format = (n, unit = '') => (n === null ? noData : n.toLocaleString(locale) + unit);
const services = {
  web: local('Сайт и API', 'Website & API'),
  database: local('База данных', 'Database'),
  meet: local('Видеосервер', 'Video server'),
  storage: local('Хранилище', 'Storage'),
  mail: local('Почта', 'Email'),
};
const levels = [
  local('В норме', 'Healthy'),
  local('Задержка', 'Delayed'),
  local('Сбой', 'Down'),
  local('Спит', 'Asleep'),
];
let current, expiry, webExpiry, apiExpiry, timer, active;
let samples = [],
  videoSamples = [];
let videoExpiry,
  sfuExpiry,
  historyRequest,
  retryAfter = 0;
let historyRows = [];
let qualityHistory = false;
const columns = {
  meetCPU: local('Загрузка CPU', 'CPU load'),
  meetCore: local('Самое занятое ядро', 'Busiest core'),
  meetMemory: local('Память', 'Memory'),
  meetDisk: local('Диск', 'Disk'),
  meetIn: local('Входящий, кбит/с', 'Inbound, kbit/s'),
  meetOut: local('Исходящий, кбит/с', 'Outbound, kbit/s'),
  meetDrops: local('Потери интерфейса', 'Interface drops'),
  meetUDP: local('Ошибки UDP', 'UDP errors'),
  rooms: local('Комнаты', 'Rooms'),
  people: local('Участники', 'Participants'),
  cameras: local('Камеры', 'Cameras'),
  mainCPU: local('Загрузка CPU', 'CPU load'),
  mainMemory: local('Память', 'Memory'),
  mainDisk: local('Диск', 'Disk'),
  mainOut: local('Исходящий, кбит/с', 'Outbound, kbit/s'),
};
const keys = Object.keys(columns);
const sfuColumns = {
  audioIn: local('Аудиопотоки к BBB', 'Audio streams to BBB'),
  cameraIn: local('Видеопотоки к BBB', 'Video streams to BBB'),
  audioOut: local('Аудиопотоки от BBB', 'Audio streams from BBB'),
  cameraOut: local('Видеопотоки от BBB', 'Video streams from BBB'),
  iceUDP: local('Подключения UDP за 30 с', 'UDP completions per 30 s'),
  iceTCP: local('Подключения TCP за 30 с', 'TCP completions per 30 s'),
  iceErrors: local('Сбои ICE за 30 с', 'ICE failures per 30 s'),
  dtlsErrors: local('Сбои DTLS за 30 с', 'DTLS failures per 30 s'),
  lowAudioIn: local('RTP ≤ 5 · аудио к BBB, %', 'RTP ≤ 5 · audio to BBB, %'),
  lowVideoIn: local('RTP ≤ 5 · видео к BBB, %', 'RTP ≤ 5 · video to BBB, %'),
  lowAudioOut: local('RTP ≤ 5 · аудио от BBB, %', 'RTP ≤ 5 · audio from BBB, %'),
  lowVideoOut: local('RTP ≤ 5 · видео от BBB, %', 'RTP ≤ 5 · video from BBB, %'),
};
const sfuKeys = Object.keys(sfuColumns);
Object.assign(columns, sfuColumns);
const videoKeys = keys.slice(0, 11);
const days = () => (monitoring ? Number(node('period').value) : 0);
node('period').setAttribute('aria-label', local('Период', 'Period'));
node('gauge').setAttribute('aria-label', local('Показатель', 'Metric'));
node('period').onchange = node('gauge').onchange = () => render();
async function loadHistory() {
  const quality = sfuKeys.includes(node('gauge').value);
  if (quality !== qualityHistory) {
    historyRequest?.abort();
    historyRequest = null;
    historyRows = [];
    retryAfter = 0;
    qualityHistory = quality;
  }
  if (historyRequest || Date.now() < retryAfter) return;
  const request = new AbortController();
  historyRequest = request;
  const timeout = setTimeout(() => request.abort(), 5000);
  try {
    const res = await fetch(quality ? '/sfu-history' : '/history', {
      cache: 'no-store',
      redirect: 'error',
      signal: request.signal,
    });
    if (!res.ok) throw Error();
    const rows = await res.json();
    if (historyRequest !== request) return;
    historyRows = rows.map(([at, ...values]) => {
      const row = { at };
      (quality ? sfuKeys : keys).forEach((key, i) => (row[key] = values[i]));
      return row;
    });
    retryAfter = Date.now() + Math.min(300000, Number(res.headers.get('X-Remaining-Ms')));
  } catch {
    if (historyRequest !== request) return;
    historyRows = [];
    retryAfter = Date.now() + 10000;
  } finally {
    clearTimeout(timeout);
    if (historyRequest === request) {
      historyRequest = null;
      draw();
    }
  }
}
let host = 'main';
let monitoring = false;
function card(label, value, detail) {
  const el = document.createElement('article');
  for (const [tag, text] of [
    ['small', label],
    ['strong', value],
    ['small', detail],
  ]) {
    const part = document.createElement(tag);
    part.textContent = text;
    if (tag === 'strong' && text === noData) part.className = 'reading-unavailable';
    el.append(part);
  }
  return el;
}
function draw() {
  if (!current) return;
  const canvas = document.querySelector('canvas');
  const period = days();
  const key = period ? node('gauge').value : monitoring ? host + 'CPU' : 'online';
  const percent = /CPU|Core|Memory|Disk|^low/.test(key);
  const series = period
    ? historyRows.filter((v) => v.at >= Math.floor(current.at / 300) * 300 - period * 86400)
    : key === 'meetCPU'
      ? videoSamples
      : samples;
  const muted = (v) => monitoring && host === 'meet' && v.meet === 3;
  const missing = (v) => v[key] === null || muted(v);
  const points = series.filter((v) => !missing(v));
  if (!points.length || (!period && missing(current))) {
    canvas.hidden = true;
    node('range').textContent = period
      ? historyRequest
        ? local('Загрузка…', 'Loading…')
        : noData
      : muted(current)
        ? local('Сервер спит. Нет текущих показателей.', 'Server asleep. No current readings.')
        : noData;
    return;
  }
  canvas.hidden = false;

  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  const scale = Math.min(devicePixelRatio, 2);
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  const style = getComputedStyle(document.body);
  const peak = Math.max(1, ...points.map((v) => v[key]));
  const step = 10 ** Math.max(0, Math.floor(Math.log10(peak)) - 1);
  const max = percent ? 100 : Math.ceil((peak * 1.08) / step) * step;
  const ink = style.getPropertyValue('--accent');
  ctx.font = '12px Golos, sans-serif';
  const label = (n) => format(n) + (percent ? '%' : '');
  const left = ctx.measureText(label(max)).width + 12,
    right = w - 8,
    bottom = h - 12;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = style.getPropertyValue('--muted');
  ctx.strokeStyle = style.getPropertyValue('--line');
  for (let i = 0; i <= 2; i++) {
    const y = bottom - (i * (bottom - 12)) / 2;
    ctx.fillText(label(Math.round((max * i) / 2)), 0, y);
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();
  }
  const endAt = Math.max(current.at, points.at(-1).at);
  const span = period ? period * 86400 + 300 : Math.max(30, endAt - points[0].at);
  const runs = [];
  let interrupted = true;
  for (const v of series) {
    if (missing(v)) {
      interrupted = true;
      continue;
    }
    if (interrupted || v.at - runs.at(-1).at(-1).at > (period ? 300 : 15)) runs.push([]);
    interrupted = false;
    const run = runs.at(-1);
    run.push(v);
  }
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const run of runs) {
    const line = [];
    for (const [i, v] of run.entries()) {
      const window = period ? [v] : run.slice(0, i + 1).filter((t) => v.at - t.at < 60);
      const mean = window.reduce((sum, t) => sum + t[key], 0) / window.length;
      const x = right - ((endAt - v.at) * (right - left)) / span;
      const y = bottom - (mean * (bottom - 12)) / max;
      if (period && line.length && Math.floor(line.at(-1).x) === Math.floor(x)) {
        line.at(-1).y = Math.min(line.at(-1).y, y);
      } else line.push({ x, y });
    }
    const end = line.at(-1);
    ctx.beginPath();
    ctx.moveTo(line[0].x, line[0].y);
    for (let i = 1; i < line.length - 1; i++) {
      const a = line[i],
        b = line[i + 1];
      if (period) ctx.lineTo(a.x, a.y);
      else ctx.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
    }
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
    ctx.lineTo(end.x, bottom);
    ctx.lineTo(line[0].x, bottom);
    ctx.closePath();
    ctx.globalAlpha = 0.065;
    ctx.fill();
    ctx.globalAlpha = 1;
    if (run === runs.at(-1) || run.length === 1) {
      ctx.beginPath();
      ctx.arc(end.x, end.y, 3.3, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
  if (period) {
    const date = new Intl.DateTimeFormat(locale, {
      timeZone: 'Europe/Moscow',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    node('range').textContent =
      date.format(points[0].at * 1000) +
      ' – ' +
      date.format((points.at(-1).at + 300) * 1000) +
      local(' МСК · максимум ', ' MSK · peak ') +
      format(maxValue(points, key), percent ? '%' : '');
    return;
  }
  node('range').textContent =
    points.length < 2
      ? local('История появится после следующих замеров', 'Waiting for more readings')
      : clock.format(points[0].at * 1000) +
        ' – ' +
        clock.format(points.at(-1).at * 1000) +
        local(' МСК · максимум ', ' MSK · peak ') +
        format(maxValue(points, key)) +
        (percent ? '%' : '');
}
function maxValue(points, key) {
  return Math.max(...points.map((v) => v[key]));
}
const apiDuration = (n) => format(n, local(' мс', ' ms'));
const apiHour = new Intl.DateTimeFormat(locale, {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Moscow',
});
function apiTiming(label, sample, legacy, through) {
  const timing = document.createElement('span');
  timing.className = 'api-latency';
  if (!sample) {
    const text = legacy == null ? noData : local('p95 за 10 мин ≈ ', '10-min p95 ≈ ') + apiDuration(legacy);
    timing.textContent = label + ' · ' + text;
    return timing;
  }
  const period = sample.hours === 24 ? local('24 ч', '24 h') : local('7 дн.', '7 days');
  const end = apiHour.format(through * 1000);
  const count = local('запросов: ', 'Requests: ') + format(sample.count);
  const parts = [label, period + local(' до ', ' until ') + end + local(' МСК', ' MSK'), count];
  if (sample.coverageSec < sample.hours * 3600) {
    const hours = Math.floor(sample.coverageSec / 3600);
    const remaining = Math.floor((sample.coverageSec % 3600) / 60);
    const coverage = hours
      ? format(hours, local(' ч ', ' h ')) + format(remaining, local(' мин', ' min'))
      : format(remaining, local(' мин', ' min'));
    parts.push(local('История: ', 'History: ') + coverage);
  }
  if (sample.count >= 20) {
    parts.push(sample.p95Ms === null ? local('p95 > 60 с', 'p95 > 60 s') : 'p95 ≈ ' + apiDuration(sample.p95Ms));
    if (sample.count < 100) parts.push(local('Малая выборка', 'Small sample'));
  } else {
    parts.push(local('Мало данных для p95', 'Too few samples for p95'));
    if (sample.lastMs !== null) {
      const last = sample.lastMs > 60000 ? local('> 60 с', '> 60 s') : apiDuration(sample.lastMs);
      parts.push(local('Последний замер: ', 'Last measurement: ') + last);
    }
  }
  timing.textContent = parts.join(' · ');
  return timing;
}
function render() {
  node('overview').setAttribute('aria-pressed', String(!monitoring));
  node('monitor').setAttribute('aria-pressed', String(monitoring));
  document.querySelector('h1').textContent = monitoring
    ? local('Мониторинг', 'Monitoring')
    : local('Обзор', 'Overview');
  node('hosts').hidden = !monitoring;
  for (const id of ['main', 'meet']) node(id).setAttribute('aria-pressed', String(host === id));
  const s = current;
  if (!s) return;
  const sleeping = host === 'meet' && s.meet === 3;
  const reading = (key, unit) => (sleeping ? '—' : format(s[host + key], unit));
  node('cards').replaceChildren(
    ...(monitoring
      ? [
          card(local('Процессор', 'CPU'), reading('CPU', '%'), local('Загрузка', 'Load')),
          card(local('Память', 'Memory'), reading('Memory', '%'), local('Использовано', 'Used')),
          card(local('Диск', 'Disk'), reading('Disk', '%'), local('Занято', 'Used')),
          card(local('Исходящий', 'Outbound'), reading('Out', ''), local('кбит/с', 'kbit/s')),
        ]
      : [
          card(local('Пользователи', 'Users'), format(s.users), local('Всего аккаунтов', 'Total accounts')),
          card(local('Сейчас онлайн', 'Online now'), format(s.online), local('Пользователей', 'Users')),
          card(local('Видеокомнаты', 'Video rooms'), format(s.rooms), local('С участниками', 'With participants')),
          card(local('Уроков сегодня', 'Lessons today'), format(s.lessons), local('По расписанию', 'Scheduled')),
        ]),
  );
  node('history').hidden = !monitoring;
  node('gauge').hidden = !days();
  if (node('gauge').dataset.host !== host) {
    node('gauge').dataset.host = host;
    node('gauge').replaceChildren(
      ...(host === 'meet' ? [...videoKeys, ...sfuKeys] : keys.slice(11)).map((key) => new Option(columns[key], key)),
    );
  }
  if (days()) loadHistory();
  node('method').textContent = days()
    ? local('Максимумы за 5 минут', '5-minute peaks')
    : local('До 30 минут · среднее за минуту', 'Up to 30 minutes · 1-minute average');
  node('metric').textContent = days()
    ? columns[node('gauge').value] + ' · ' + node(host).textContent
    : monitoring
      ? local('Загрузка CPU · ', 'CPU load · ') + node(host).textContent
      : local('Пользователи онлайн', 'Online users');
  const alerts = [];
  node('services').replaceChildren(
    ...Object.entries(services).map(([k, label]) => {
      const item = document.createElement('div'),
        value = document.createElement('span');
      item.className = 'service';
      item.textContent = label;
      const level = s[k];
      value.className = level === null ? '' : ['ok', 'degraded', 'down', 'sleep'][level];
      const latency = k === 'web' && level !== 2 && s.apiMs !== null ? format(s.apiMs, local(' мс · ', ' ms · ')) : '';
      value.textContent = latency + (level === null ? noData : levels[level]);
      if (k === 'meet' && level === null && s.people != null) value.textContent = local('Данные получены', 'Reporting');
      item.append(value);
      if (k === 'web') {
        item.append(
          apiTiming(local('Чтение', 'Reads'), s.apiLatency?.read, s.apiReadP95Ms, s.apiLatency?.through),
          apiTiming(local('Запись', 'Writes'), s.apiLatency?.write, s.apiWriteP95Ms, s.apiLatency?.through),
        );
      }
      if (s[k] === 1 || s[k] === 2) alerts.push(label + ' — ' + levels[s[k]].toLowerCase());
      return item;
    }),
  );
  node('notice').textContent = alerts.join(' · ');
  node('stamp').textContent = local('Снимок в ', 'Snapshot at ') + clock.format(s.at * 1000) + local(' МСК', ' MSK');
  node('video').textContent =
    s.meet === 3
      ? local('Meet спит. Панель не запускает сервер.', 'Meet is asleep. The dashboard will not wake it.')
      : s.rooms === null
        ? local('Видеокомнаты: ', 'Video rooms: ') + noData
        : local('Открыто комнат: ', 'Open rooms: ') +
          format(s.rooms) +
          local(
            '. Лимит беты — 4 индивидуальных или 1 групповое занятие.',
            '. Beta limit is 4 individual lessons or 1 group lesson.',
          );
  if (s.meet !== 3 && s.people != null) {
    node('video').textContent = ['rooms', 'people', 'cameras']
      .map((key) => columns[key] + ' · ' + format(s[key]))
      .join('  /  ');
  }
  if (monitoring && host === 'meet' && s.meet !== 3 && 'meetCore' in s) {
    node('video').textContent +=
      '  /  ' +
      ['meetCore', 'meetIn', 'meetDrops', 'meetUDP']
        .map((key) => columns[key] + ' · ' + format(s[key], key === 'meetCore' ? '%' : ''))
        .join('  /  ');
  }
  if (monitoring && host === 'meet' && !sleeping) {
    const line = (text) => {
      const span = document.createElement('span');
      span.className = 'webrtc';
      span.textContent = text;
      node('video').append(span);
    };
    if (s.audioIn == null) line('WebRTC · ' + noData);
    else {
      const pair = (from, i = 0) => [from[i], from[i + 1]].map((v) => format(v)).join(' / ');
      const flows = sfuKeys.map((k) => s[k]);
      line(
        local('Потоки к BBB / от BBB', 'Streams to / from BBB') +
          ' · ' +
          local('Аудио ', 'Audio ') +
          pair([s.audioIn, s.audioOut]) +
          ' · ' +
          local('Видео ', 'Video ') +
          pair([s.cameraIn, s.cameraOut]),
      );
      line(
        local('За 30 с · Подключения UDP / TCP ', '30 s · UDP / TCP completions ') +
          pair(flows, 4) +
          local(' · Сбои ICE / DTLS ', ' · ICE / DTLS failures ') +
          pair(flows, 6),
      );
      const scores = flows.slice(8).map((v) => format(v, '%'));
      line(
        local(
          'Доля оценок RTP ≤ 5 из 10 за 30 с · к BBB / от BBB',
          'Share of RTP scores ≤ 5 of 10 in 30 s · to / from BBB',
        ),
      );
      line(
        scores.every((x) => x === noData)
          ? noData
          : local('Аудио ', 'Audio ') +
              scores[0] +
              ' / ' +
              scores[2] +
              local(' · Видео ', ' · Video ') +
              scores[1] +
              ' / ' +
              scores[3],
      );
    }
  }
  node('queue').textContent = local('Писем в очереди: ', 'Queued emails: ') + format(s.queue);
  node('content').hidden = false;
  draw();
}
function unavailable() {
  clearTimeout(videoExpiry);
  clearTimeout(sfuExpiry);
  historyRequest?.abort();
  historyRequest = null;
  historyRows = [];
  retryAfter = 0;
  clearTimeout(webExpiry);
  clearTimeout(apiExpiry);
  current = null;
  if (node('content').contains(document.activeElement))
    node(monitoring ? 'monitor' : 'overview').focus({ preventScroll: true });
  node('content').hidden = true;
  for (const timing of document.querySelectorAll('.api-latency')) timing.remove();
  node('stamp').textContent = '';
  node('notice').textContent = local('Нет свежих данных. Показатели скрыты.', 'No fresh data. Metrics hidden.');
}
const hasReadings = (sample) => Object.entries(sample).some(([key, value]) => key !== 'at' && value !== null);
function sourceExpiry(res, header, elapsed, snapshotLeft, sample, fields, required = false) {
  const remaining = res.headers.get(header);
  if (remaining === null && !required) return;
  const ttl = Number(remaining);
  const left = ttl - elapsed;
  const clear = () => {
    for (const key of fields) sample[key] = null;
  };
  if (!(left > 0 && ttl <= 150000)) clear();
  else if (left < snapshotLeft) {
    return setTimeout(() => {
      clear();
      if (hasReadings(sample)) render();
      else unavailable();
    }, left);
  }
}
async function update() {
  if (document.hidden) return;
  const request = new AbortController();
  active = request;
  const stop = setTimeout(() => request.abort(), 4000);
  const start = performance.now();
  const wall = Date.now();
  try {
    const res = await fetch('/snapshot', {
      cache: 'no-store',
      headers: { 'X-OVC-Web-TTL': '1', 'X-OVC-API-TTL': '1' },
      redirect: 'error',
      signal: request.signal,
    });
    if (!res.ok) throw Error();
    const s = await res.json();
    if (active !== request) return;
    const elapsed = Math.max(performance.now() - start, Date.now() - wall);
    const left = Number(res.headers.get('X-Remaining-Ms')) - elapsed;
    if (!(left > 0 && left <= 30000)) throw Error();
    clearTimeout(expiry);
    expiry = setTimeout(unavailable, left);
    clearTimeout(webExpiry);
    clearTimeout(apiExpiry);
    clearTimeout(videoExpiry);
    clearTimeout(sfuExpiry);
    let videoAt = s.at;
    if (s.meet !== 3 && res.headers.has('X-OVC-Video')) {
      const [at, ...values] = JSON.parse(res.headers.get('X-OVC-Video'));
      videoAt = at;
      videoKeys.forEach((key, i) => (s[key] = values[i]));
      videoExpiry = sourceExpiry(res, 'X-Video-Remaining-Ms', elapsed, left, s, videoKeys, true);
    }
    if (s.meet !== 3 && res.headers.has('X-OVC-SFU')) {
      const values = JSON.parse(res.headers.get('X-OVC-SFU'));
      sfuKeys.forEach((k, i) => (s[k] = values[i + 1]));
      sfuExpiry = sourceExpiry(res, 'X-SFU-Remaining-Ms', elapsed, left, s, sfuKeys, true);
    }
    webExpiry = sourceExpiry(res, 'X-Web-Remaining-Ms', elapsed, left, s, ['web']);
    apiExpiry = sourceExpiry(
      res,
      'X-API-Remaining-Ms',
      elapsed,
      left,
      s,
      ['apiLatency', 'apiReadP95Ms', 'apiWriteP95Ms'],
      true,
    );
    if (!hasReadings(s)) throw Error();
    if (samples.length && samples.at(-1).at > s.at) samples = [];
    samples = samples.filter((v) => s.at - v.at < 1800 && v.at !== s.at).slice(-179);
    samples.push({ at: s.at, online: s.online, mainCPU: s.mainCPU });
    if (videoSamples.length && videoSamples.at(-1).at > videoAt) videoSamples = [];
    videoSamples = videoSamples.filter((v) => videoAt - v.at < 1800 && videoAt !== v.at).slice(-179);
    videoSamples.push({ at: videoAt, meetCPU: s.meetCPU, meet: s.meet });
    current = s;
    render();
  } catch {
    if (active === request) unavailable();
  } finally {
    clearTimeout(stop);
    if (active === request) {
      active = null;
      timer = setTimeout(update, 10000);
    }
  }
}
function stop() {
  clearTimeout(timer);
  clearTimeout(expiry);
  active?.abort();
  active = null;
  unavailable();
}
document.addEventListener('visibilitychange', () => {
  stop();
  if (!document.hidden) update();
});
window.addEventListener('pagehide', stop);
window.addEventListener('pageshow', () => {
  if (active || timer) stop();
  update();
});
node('overview').onclick = () => {
  monitoring = false;
  render();
};
node('monitor').onclick = () => {
  monitoring = true;
  render();
};
for (const id of ['main', 'meet'])
  node(id).onclick = () => {
    host = id;
    render();
  };
function theme(dark) {
  document.body.classList.toggle('dark', dark);
  node('theme').setAttribute('aria-pressed', String(dark));
  draw();
}
node('theme').onclick = () => theme(!document.body.classList.contains('dark'));
theme(matchMedia('(prefers-color-scheme: dark)').matches);
window.addEventListener('resize', draw);
document.fonts.ready.then(draw);
