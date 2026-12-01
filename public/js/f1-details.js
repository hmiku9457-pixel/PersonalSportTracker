import { loadJson } from './data-loader.js';
import { predictionSeason, predictionWeekend } from './f1-predictions.js';
import { weekendInfo } from './f1-weekend.js';
import { allDrivers, seriesFor, totalWeekendPoints, rankBounds, pointsRankAt, championshipGaps, funSessionChampionship } from './f1-utils.js';

const picker = document.querySelector('#f1-season');
const info = document.querySelector('#f1-season-info');
const status = document.querySelector('#f1-status');
const content = document.querySelector('#f1-detail-content');
const gpNavigation = document.querySelector('#f1-gp-navigation');
const dialog = document.querySelector('#f1-race-dialog');
const dialogBody = document.querySelector('#f1-dialog-body');
const dialogTitle = document.querySelector('#f1-dialog-title');
document.querySelector('#f1-dialog-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });

let season = null;
let rows = [];
let shown = new Set();
let focusId = null;
let selectedRound = null;
let seasonLoadToken = 0;
let chartZoom = 100;
let matrixScrollLeft = 0;
let disposeSeasonChart = null;

const NS = 'http://www.w3.org/2000/svg';
const PALETTE = {
  red_bull: '#4076e1', mclaren: '#fa953a', ferrari: '#e84b4b',
  mercedes: '#49c6bd', aston_martin: '#57a887', alpine: '#ee82c5',
  williams: '#66a6ee', haas: '#b7b9c3', rb: '#8597eb',
  sauber: '#6cca70', audi: '#cb636b', cadillac: '#dbc5a5',
  renault: '#edca4d', force_india: '#eb94bd', toro_rosso: '#768fdd',
  lotus_f1: '#cabd7b', brawn: '#d6d6d6'
};

function elt(tag, cls = '', text = null) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== null) node.textContent = String(text);
  return node;
}
function svgElt(tag, props = {}) {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(props)) node.setAttribute(key, String(value));
  return node;
}
function button(label, callback, extraClass = '') {
  const node = elt('button', 'f1-button ' + extraClass, label);
  node.type = 'button';
  node.addEventListener('click', callback);
  return node;
}
function card(title, className = '') {
  const section = elt('section', 'detail-card f1-detail-card ' + className);
  section.append(elt('h2', '', title));
  return section;
}
function number(value) {
  return new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 }).format(Number(value || 0));
}
function pointStatus(item) {
  if (!item) return 'Did not participate';
  return (item.positionText ? 'P' + item.positionText : '–') +
    ' · ' + number(item.points) + ' points' +
    (item.status ? ' · ' + item.status : '');
}
function selectDriver(id) {
  focusId = focusId === id ? null : id;
  if (focusId) shown.add(id);
  render();
}
function addFocus(row, id) {
  row.classList.add('f1-selectable');
  row.tabIndex = 0;
  row.setAttribute('role', 'button');
  row.setAttribute('aria-label', 'Highlight driver ' + id);
  row.addEventListener('click', () => selectDriver(id));
  row.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      selectDriver(id);
    }
  });
}
function teamColor(driver) {
  const id = driver.currentConstructorId ?? driver.constructorIds?.at(-1) ?? '';
  if (PALETTE[id]) return PALETTE[id];
  let h = 0;
  for (const c of id || driver.driverId) h = (h * 33 + c.charCodeAt(0)) % 360;
  return 'hsl(' + h + ' 62% 65%)';
}
function dashFor(driver) {
  const mates = rows.filter(d => d.currentConstructorId &&
    d.currentConstructorId === driver.currentConstructorId);
  return mates.findIndex(d => d.driverId === driver.driverId) > 0 ? '8 5' : null;
}
function table(headers) {
  const result = elt('table', 'f1-standings-table');
  const thead = elt('thead');
  const tr = elt('tr');
  for (const h of headers) tr.append(elt('th', '', h));
  thead.append(tr);
  result.append(thead);
  const body = elt('tbody');
  result.append(body);
  return [result, body];
}
function td(text) { return elt('td', '', text); }
function labelValue(bounds, side) {
  if (!bounds[side]) return '–';
  return 'P' + bounds[side];
}

const TEAM_LOGO_SLUGS = {
  ferrari: 'ferrari', mercedes: 'mercedes', mclaren: 'mclaren',
  red_bull: 'redbullracing', rb: 'racingbulls',
  aston_martin: 'astonmartin', alpine: 'alpine',
  williams: 'williams', haas: 'haasf1team',
  audi: 'audi', cadillac: 'cadillac',
  sauber: 'kicksauber', alfa: 'alfaromeo',
  alpha_tauri: 'alphatauri', alphatauri: 'alphatauri',
  toro_rosso: 'tororosso', force_india: 'forceindia',
  racing_point: 'racingpoint', renault: 'renault',
  lotus_f1: 'lotus', brawn: 'brawn', manor: 'manor',
  marussia: 'marussia', hrt: 'hrt', caterham: 'caterham'
};
function teamName(id) {
  const standing = season.constructors?.find(team => team.constructorId === id);
  if (standing?.name) return standing.name;
  for (const race of season.races ?? []) {
    const participant = [...(race.results ?? []), ...(race.sprintResults ?? [])]
      .find(item => item.constructorId === id && item.constructorName);
    if (participant) return participant.constructorName;
  }
  return id.replace(/_/g, ' ');
}
function teamBadge(id, secondary = false) {
  const name = teamName(id);
  const badge = elt('span', 'f1-team-badge' + (secondary ? ' f1-team-badge--previous' : ''));
  badge.title = name + (secondary ? ' · former team this season' : ' · most recent team');
  badge.setAttribute('role', 'img');
  badge.setAttribute('aria-label', badge.title);
  const fallback = () => {
    const words = id.split(/[_\s-]+/g);
    const abbrev = words.length > 1 ?
      words.map(part => part.slice(0, 1)).join('').slice(0, 3).toUpperCase() :
      id.slice(0, 2).toUpperCase();
    const mark = elt('span', 'f1-team-badge-fallback', abbrev);
    mark.style.setProperty('--team-logo-color', PALETTE[id] || '#64748b');
    badge.replaceChildren(mark);
  };
  const slug = TEAM_LOGO_SLUGS[id];
  if (!slug) {
    fallback();
    return badge;
  }
  const year = Number(season.year);
  // Formula1.com publishes full-colour "logo" marks from 2024 onward.
  // The original CDN endpoints do not require an image extension.
  // Earlier grids (2019–2023) used small coloured PNG marks instead.
  const oldSlugs = {
    red_bull: 'red-bull-racing', aston_martin: 'aston-martin',
    haas: 'haas-f1-team', sauber: 'alfa-romeo', alfa: 'alfa-romeo-racing',
    rb: 'alphatauri', alphatauri: 'alphatauri',
    toro_rosso: 'toro-rosso', force_india: 'force-india',
    racing_point: 'racing-point'
  };
  const oldSlug = oldSlugs[id] || slug;
  const candidates = year >= 2024
    ? [...new Set([year, 2025, 2026])].filter(y => y >= 2024).flatMap(y => {
      const currentSlug = y === 2024 && id === 'rb' ? 'rb' :
        y === 2024 && id === 'haas' ? 'haas' : slug;
      return [
        'https://media.formula1.com/image/upload/common/f1/' + y + '/' +
          currentSlug + '/' + y + currentSlug + 'logo',
        'https://media.formula1.com/image/upload/common/f1/' + y + '/' +
          currentSlug + '/' + y + currentSlug + 'logo.svg'
      ];
    })
    : year >= 2019 ? [
      'https://media.formula1.com/content/dam/fom-website/teams/' + year + '/' + oldSlug + '-logo.png'
    ] : [];
  const urls = candidates;
  const img = elt('img', 'f1-team-badge-image');
  img.alt = '';
  img.loading = 'lazy';
  img.decoding = 'async';
  let attempt = 0;
  img.addEventListener('error', () => {
    attempt++;
    if (attempt < urls.length) img.src = urls[attempt];
    else fallback();
  });
  if (!urls.length) {
    fallback();
    return badge;
  }
  img.src = urls[0];
  badge.append(img);
  return badge;
}
function teamBadgeCell(item, isTeam) {
  const cell = td('');
  cell.classList.add('f1-standings-logo-cell');
  const badges = elt('div', 'f1-team-badges');
  const teams = isTeam ? [item.constructorId] : (item.teamsThisSeason ?? []);
  for (const [i, id] of teams.entries()) if (id) badges.append(teamBadge(id, i > 0));
  if (!badges.childElementCount) badges.append(elt('span', 'f1-muted', '–'));
  cell.append(badges);
  return cell;
}
function formatGap(value) {
  return value === null || value === 0 ? '–' : '−' + number(value);
}

function panelStandings(type) {
  const isTeam = type === 'constructors';
  const items = isTeam ? (season.constructors ?? []) : rows;
  const panel = card(isTeam ? 'Constructors’ Championship' : 'Drivers’ Championship');
  if (isTeam && !items.length) {
    panel.append(elt('p', 'f1-muted', 'There was no Constructors’ Championship in this season.'));
    return panel;
  }
  const [result, body] = table(['#', '', isTeam ? 'Team' : 'Driver', 'Pts',
    'Δ 1.', 'Δ prev.', 'Best*', 'Worst*']);
  result.classList.add('f1-standings-table--logos');
  result.tHead.rows[0].cells[1].setAttribute('aria-label', 'Team logos');
  result.tHead.rows[0].cells[4].title = 'Points behind the leader';
  result.tHead.rows[0].cells[5].title = 'Points behind the previous position';
  for (const [index, item] of items.entries()) {
    const tr = elt('tr');
    if (item.position >= 1 && item.position <= 3) tr.classList.add(['zone-gold', 'zone-silver', 'zone-bronze'][item.position - 1]);
    const bounds = rankBounds(season, item, items, isTeam);
    const gaps = championshipGaps(items, index);
    tr.append(td(item.position ?? '–'), teamBadgeCell(item, isTeam), td(item.name),
      td(number(item.points)), td(formatGap(gaps.leader)),
      td(formatGap(gaps.previous)), td(labelValue(bounds, 'best')),
      td(labelValue(bounds, 'worst')));
    if (isTeam) {
      tr.classList.add('f1-constructor-row');
      tr.style.setProperty('--team-row-color', PALETTE[item.constructorId] || '#64748b');
    } else {
      addFocus(tr, item.driverId);
      if (item.driverId === focusId) tr.classList.add('f1-focused');
      const color = teamColor(item);
      // The continuous accent extends across both the logo and driver name.
      for (const cell of [tr.children[1], tr.children[2]]) {
        cell.style.setProperty('--driver-color', color);
        cell.classList.add('f1-name-with-stripe');
      }
    }
    body.append(tr);
  }
  const wrap = elt('div', 'f1-standings-viewport');
  wrap.append(result);
  panel.append(wrap);
  const explanation = elt('p', 'f1-card-note');
  const hasRemaining = season.races.some(r => !r.results?.length || (r.sprintDate && !r.sprintResults?.length));
  explanation.textContent = hasRemaining ?
    '* Mathematical outer rank bounds, not guaranteed or exactly attainable scenarios. Ties and mutually compatible results may narrow the attainable range.' :
    'Final standings. The table uses the official championship standings.';
  panel.append(explanation);
  return panel;
}

function panelChart() {
  const panel = card('Points progression · Drivers’ Championship', 'f1-wide');
  const toolbar = elt('div', 'f1-chart-toolbar');
  const legend = elt('div', 'f1-driver-legend');
  for (const driver of rows) {
    const active = shown.has(driver.driverId);
    const chip = button(driver.shortName || driver.familyName || driver.name, () => {
      if (active) shown.delete(driver.driverId);
      else shown.add(driver.driverId);
      if (focusId && !shown.has(focusId)) focusId = null;
      render();
    }, 'f1-driver-chip' + (active ? '' : ' f1-driver-chip--off'));
    chip.style.setProperty('--driver-color', teamColor(driver));
    chip.title = driver.name;
    chip.setAttribute('aria-pressed', String(active));
    if (focusId === driver.driverId) chip.classList.add('f1-chip-focused');
    legend.append(chip);
  }
  const commands = elt('div', 'f1-chart-commands');
  const driverCommands = elt('div', 'f1-chart-driver-commands');
  driverCommands.append(button('All', () => { shown = new Set(rows.map(r => r.driverId)); render(); }),
    button('None', () => { shown.clear(); focusId = null; render(); }));
  commands.append(driverCommands);
  toolbar.append(legend, commands);
  panel.append(toolbar);

  const plotted = season.races.filter(r => r.results?.length || r.sprintResults?.length);
  if (!plotted.length) {
    panel.append(elt('p', 'f1-muted', 'No race points recorded for this season yet.'));
    return panel;
  }
  const naturalWidth = Math.max(760, 95 + (plotted.length - 1) * 42);
  const visibleRows = rows.filter(d => shown.has(d.driverId));
  const traces = visibleRows.map(d => ({
    driver: d,
    points: seriesFor(season, d.driverId)
      .filter(point => point.race.results?.length || point.race.sprintResults?.length)
  }));
  const maxScore = Math.max(10, ...traces.flatMap(t => t.points.map(p => p.cumulative)));
  const maxY = Math.ceil(maxScore / 25) * 25;
  const graph = elt('div', 'f1-chart-scroll f1-chart-compact');
  const svg = svgElt('svg', {
    role: 'img', 'aria-label': 'Cumulative points progression of all visible drivers'
  });
  // Recalculate the SVG coordinate system rather than stretching text or
  // increasing chart height when the user zooms horizontally.
  svg.style.minWidth = '0';
  let lastWidth = 0, lastHeight = 0, frame = 0, observer = null;
  const zoomControls = elt('div', 'f1-chart-zoom-controls');
  const zoomOut = button('−', () => changeZoom(chartZoom - 25), 'f1-chart-zoom-button');
  const zoomIn = button('+', () => changeZoom(chartZoom + 25), 'f1-chart-zoom-button');
  const zoomValue = elt('output', 'f1-chart-zoom-value');
  const fit = button('Fit', () => changeZoom(100), 'f1-chart-zoom-fit');
  zoomOut.setAttribute('aria-label', 'Zoom out of points chart');
  zoomIn.setAttribute('aria-label', 'Zoom in on points chart');
  zoomValue.setAttribute('aria-live', 'polite');
  function changeZoom(next) {
    chartZoom = Math.max(75, Math.min(250, next));
    scheduleLayout();
    zoomValue.textContent = chartZoom + '%';
    zoomOut.disabled = chartZoom <= 75;
    zoomIn.disabled = chartZoom >= 250;
    fit.disabled = chartZoom === 100;
    if (chartZoom <= 100) graph.scrollLeft = 0;
  }
  zoomControls.append(zoomOut, zoomValue, zoomIn, fit);
  commands.append(zoomControls);
  changeZoom(chartZoom);
  function drawPlot(width, height) {
    const x1 = 48, x2 = Math.max(x1 + 1, width - 24), y1 = 20, y2 = Math.max(y1 + 1, height - 46);
    const x = index => x1 + index / Math.max(1, plotted.length - 1) * (x2 - x1);
    const y = score => y2 - score / maxY * (y2 - y1);
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    svg.style.width = width + 'px';
    svg.style.height = height + 'px';
    svg.replaceChildren();
    for (let tick = 0; tick <= 4; tick++) {
      const score = maxY * tick / 4;
      const yy = y(score);
      svg.append(svgElt('line', { x1, x2, y1: yy, y2: yy, class: 'f1-chart-grid-line' }));
      const axis = svgElt('text', { x: x1 - 10, y: yy + 4, class: 'f1-chart-label', 'text-anchor': 'end' });
      axis.textContent = number(score);
      svg.append(axis);
    }
    const step = Math.max(1, Math.ceil(plotted.length / Math.max(2, Math.min(24, Math.floor((x2 - x1) / 48)))));
    plotted.forEach((race, index) => {
      if (index % step !== 0 && index !== plotted.length - 1) return;
      const label = svgElt('text', { x: x(index), y: y2 + 23, class: 'f1-chart-label', 'text-anchor': 'middle' });
      label.textContent = 'R' + race.round;
      svg.append(label);
    });
    for (const trace of traces) {
      const driver = trace.driver;
      const color = teamColor(driver);
      const points = trace.points.map((point, i) => x(i) + ',' + y(point.cumulative)).join(' ');
      const isFocused = focusId === driver.driverId;
      const faded = focusId && !isFocused;
      const line = svgElt('polyline', {
        points, fill: 'none', stroke: color, 'stroke-width': isFocused ? 4 : 2,
        opacity: faded ? 0.18 : 0.95, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
        'stroke-dasharray': dashFor(driver) ?? 'none', class: 'f1-chart-line'
      });
      svg.append(line);
      // Wider, invisible hit-area for precise pointer/touch interaction.
      const hit = svgElt('polyline', {
        points, fill: 'none', stroke: 'transparent', 'stroke-width': 13,
        class: 'f1-chart-hit', 'pointer-events': 'stroke'
      });
      hit.addEventListener('click', () => selectDriver(driver.driverId));
      const title = svgElt('title');
      title.textContent = driver.name + ' – select to highlight';
      hit.append(title);
      svg.append(hit);
      trace.points.forEach((point, i) => {
        const marker = svgElt('circle', {
          cx: x(i), cy: y(point.cumulative), r: isFocused ? 4 : 2.6,
          fill: color, opacity: faded ? 0.2 : 1, class: 'f1-chart-point',
          tabindex: '0', role: 'button', 'aria-label': driver.name + ', ' + point.race.name +
            ': ' + number(point.cumulative) + ' points'
        });
        const tooltip = svgElt('title');
        tooltip.textContent = driver.name + ' · ' + point.race.name + ' · ' +
          number(point.cumulative) + ' points · points rank ' +
          pointsRankAt(season, point.index, driver.driverId, rows);
        marker.append(tooltip);
        marker.addEventListener('click', () => showChartReadout(driver, point));
        marker.addEventListener('keydown', e => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showChartReadout(driver, point); }
        });
        svg.append(marker);
      });
    }
  }
  graph.append(svg);
  panel.append(graph);
  const readout = elt('p', 'f1-chart-readout f1-muted', 'Select a line to highlight a driver · Select a point to view the race standings.');
  readout.id = 'f1-chart-readout';
  panel.append(readout);

  function layout() {
    frame = 0;
    if (!panel.isConnected || graph.clientWidth <= 0) return;
    const driverPanel = content.querySelector('#f1-season-card-drivers');
    const driverRows = driverPanel?.querySelectorAll('tbody tr');
    const lastRow = driverRows?.[Math.min(10, driverRows.length) - 1];
    const desktop = window.matchMedia('(min-width: 1191px)').matches;
    // Compare the whole card (heading, toolbar, chart, readout, padding)
    // with the bottom edge of the tenth standings row, not just the SVG.
    const overhead = panel.getBoundingClientRect().height - graph.getBoundingClientRect().height;
    const preferred = Math.min(340, Math.max(180, graph.clientWidth * 340 / naturalWidth));
    const budget = desktop && lastRow ? lastRow.getBoundingClientRect().bottom - panel.getBoundingClientRect().top - overhead : preferred;
    const scrollbarHeight = Math.max(0, graph.offsetHeight - graph.clientHeight);
    const height = Math.max(1, Math.floor(Math.min(preferred, budget - scrollbarHeight)));
    const width = Math.max(100, Math.round(graph.clientWidth * chartZoom / 100));
    if (width === lastWidth && height === lastHeight) return;
    lastWidth = width; lastHeight = height;
    drawPlot(width, height);
  }
  function scheduleLayout() {
    if (!frame) frame = requestAnimationFrame(layout);
  }
  // Start after both columns have been mounted. Observe layout changes such
  // as wrapped driver buttons, font loading, resizing and updated readouts.
  const setup = requestAnimationFrame(() => {
    if (!panel.isConnected) return;
    if (typeof ResizeObserver === 'function') {
      observer = new ResizeObserver(scheduleLayout);
      for (const target of [panel, toolbar, graph, readout, content.querySelector('#f1-season-card-drivers')]) {
        if (target) observer.observe(target);
      }
    }
    scheduleLayout();
  });
  window.addEventListener('resize', scheduleLayout);
  disposeSeasonChart = () => {
    cancelAnimationFrame(setup);
    if (frame) cancelAnimationFrame(frame);
    observer?.disconnect();
    window.removeEventListener('resize', scheduleLayout);
  };
  return panel;
}
function showChartReadout(driver, point) {
  focusId = driver.driverId;
  shown.add(driver.driverId);
  render();
  const target = document.querySelector('#f1-chart-readout');
  if (target) target.textContent = driver.name + ' · ' + point.race.name +
    ' · ' + number(point.cumulative) + ' total points · points rank ' +
    pointsRankAt(season, point.index, driver.driverId, rows) + ' (excluding tie-breaks).';
}

function raceResultLine(race, driverId, sprint = false) {
  const item = (sprint ? race.sprintResults : race.results)?.find(r => r.driverId === driverId);
  return pointStatus(item);
}
function openRaceDetail(race, driver) {
  dialogTitle.textContent = race.name + ' · ' + season.year;
  dialogBody.replaceChildren();
  const raceTitle = elt('p', 'f1-dialog-driver', driver.name);
  const raceLabel = elt('h3', '', 'Grand Prix');
  const raceValue = elt('p', '', raceResultLine(race, driver.driverId));
  dialogBody.append(raceTitle, raceLabel, raceValue);
  if (race.sprintDate) {
    dialogBody.append(elt('h3', '', 'Sprint'), elt('p', '', raceResultLine(race, driver.driverId, true)));
  }
  const total = totalWeekendPoints(race, driver.driverId);
  dialogBody.append(elt('p', 'f1-dialog-total',
    total === null ? 'Did not participate this weekend' :
      'Weekend points: ' + number(total)));
  dialog.showModal();
}
function panelMatrix() {
  const panel = card('Points per race weekend', 'f1-wide');
  const segment = season.races;
  const scroll = elt('div', 'f1-matrix-viewport');
  scroll.tabIndex = 0;
  scroll.setAttribute('role', 'region');
  scroll.setAttribute('aria-label', 'Scroll horizontally through race weekends');
  scroll.addEventListener('scroll', () => { matrixScrollLeft = scroll.scrollLeft; }, { passive: true });
  const matrix = elt('table', 'f1-matrix');
  const thead = elt('thead'), heading = elt('tr');
  heading.append(elt('th', '', 'Driver'));
  for (const race of segment) {
    const head = elt('th', 'f1-matrix-gp-heading');
    const gpButton = button('', () => {
      selectedRound = Number(race.round);
      updateAddress();
      render();
      window.scrollTo({ top: 0, behavior: 'auto' });
    }, 'f1-matrix-gp-button');
    gpButton.title = race.name + ' · ' + venueName(race) + (race.sprintDate ? ' (Sprint)' : '');
    gpButton.setAttribute('aria-label', 'Open Grand Prix: ' + gpButton.title);
    const circle = elt('span', 'f1-gp-circle');
    circle.append(flagImage(race.country));
    gpButton.append(circle, elt('span', 'f1-gp-label', venueName(race)));
    head.append(gpButton);
    heading.append(head);
  }
  thead.append(heading);
  const tbody = elt('tbody');
  for (const driver of rows) {
    const tr = elt('tr', driver.driverId === focusId ? 'f1-focused' : '');
    const first = elt('th', 'f1-matrix-driver');
    const driverButton = button(driver.shortName || driver.familyName || driver.name,
      () => selectDriver(driver.driverId), 'f1-matrix-name');
    driverButton.title = driver.name;
    driverButton.style.setProperty('--driver-color', teamColor(driver));
    first.append(driverButton);
    tr.append(first);
    for (const race of segment) {
      const entry = elt('td', 'f1-matrix-td');
      const pts = totalWeekendPoints(race, driver.driverId);
      const cell = button(pts === null ? '–' : number(pts),
        () => openRaceDetail(race, driver), 'f1-matrix-cell');
      cell.classList.add(pts === null ? 'f1-heat-empty' :
        pts === 0 ? 'f1-heat-zero' : pts >= 25 ? 'f1-heat-high' :
          pts >= 12 ? 'f1-heat-mid' : 'f1-heat-low');
      cell.title = driver.name + ' · ' + race.name + ': ' +
        (pts === null ? 'No participation or result yet' : number(pts) + ' points');
      entry.append(cell);
      tr.append(entry);
    }
    tbody.append(tr);
  }
  matrix.append(thead, tbody);
  scroll.append(matrix);
  panel.append(scroll);
  panel.append(elt('p', 'f1-card-note',
    'Scroll horizontally for more race weekends. Weekend points = Grand Prix + Sprint. “–” means no recorded participation. Select a cell for details.'));
  return panel;
}

const COUNTRY_CODES = {
  argentina: 'AR', australia: 'AU', austria: 'AT', azerbaijan: 'AZ',
  bahrain: 'BH', belgium: 'BE', brazil: 'BR', brasil: 'BR',
  canada: 'CA', china: 'CN', france: 'FR', germany: 'DE',
  hungary: 'HU', india: 'IN', italy: 'IT', japan: 'JP',
  korea: 'KR', 'south korea': 'KR', malaysia: 'MY', mexico: 'MX',
  monaco: 'MC', morocco: 'MA', netherlands: 'NL', holland: 'NL',
  portugal: 'PT', qatar: 'QA', russia: 'RU', 'saudi arabia': 'SA',
  singapore: 'SG', 'south africa': 'ZA', spain: 'ES', sweden: 'SE',
  switzerland: 'CH', turkey: 'TR', türkiye: 'TR',
  uae: 'AE', 'united arab emirates': 'AE', 'abu dhabi': 'AE',
  uk: 'GB', 'united kingdom': 'GB', 'great britain': 'GB',
  usa: 'US', us: 'US', 'united states': 'US', 'united states of america': 'US'
};
function flagImage(country) {
  const code = COUNTRY_CODES[String(country || '').trim().toLowerCase()];
  if (!code) return elt('span', 'f1-flag-fallback', '🏁');
  const image = elt('img', 'f1-gp-flag');
  image.src = 'https://flagcdn.com/w80/' + code.toLowerCase() + '.png';
  image.alt = '';
  image.setAttribute('aria-hidden', 'true');
  image.loading = 'lazy';
  image.decoding = 'async';
  image.draggable = false;
  image.addEventListener('error', () => image.replaceWith(elt('span', 'f1-flag-fallback', '🏁')));
  return image;
}
function venueName(race) {
  return race.locality || race.circuit || race.name;
}
function updateAddress() {
  const url = new URL(location.href);
  url.searchParams.set('season', String(season.year));
  if (selectedRound !== null) url.searchParams.set('round', String(selectedRound));
  else url.searchParams.delete('round');
  history.replaceState(null, '', url);
}
function renderGPNav() {
  const previousYear = gpNavigation.dataset.season;
  const previousScroll = gpNavigation.scrollLeft;
  gpNavigation.dataset.season = String(season.year);
  const track = elt('div', 'f1-gp-track');
  function item(label, graphic, selected, onSelect, title, extraClass = '') {
    const node = button('', onSelect, 'f1-gp-button' +
      (selected ? ' f1-gp-button--selected' : '') + extraClass);
    node.setAttribute('aria-pressed', String(selected));
    node.setAttribute('aria-label', title);
    node.title = title;
    const circle = elt('span', 'f1-gp-circle');
    circle.append(typeof graphic === 'string' ? document.createTextNode(graphic) : graphic);
    node.append(circle, elt('span', 'f1-gp-label', label));
    track.append(node);
  }
  item('Season', '🏆', selectedRound === null, () => {
    selectedRound = null;
    updateAddress();
    render();
  }, 'Season overview ' + season.year, ' f1-gp-button--season');
  for (const race of season.races) {
    const round = Number(race.round);
    item(venueName(race), flagImage(race.country), selectedRound === round, () => {
      selectedRound = round;
      updateAddress();
      render();
    }, race.name + ' · ' + venueName(race) + ' · ' + season.year);
  }
  gpNavigation.replaceChildren(track);
  if (previousYear === String(season.year)) {
    gpNavigation.scrollLeft = previousScroll;
  } else {
    const activeIndex = selectedRound === null ? 0 :
      season.races.findIndex(r => Number(r.round) === selectedRound) + 1;
    const selected = track.children[activeIndex];
    gpNavigation.scrollLeft = selected ?
      Math.max(0, selected.offsetLeft + selected.offsetWidth / 2 - gpNavigation.clientWidth / 2) : 0;
  }
}
function weekendDate(date) {
  if (!date) return 'Date TBC';
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? 'Date TBC' :
    parsed.toLocaleDateString('en-GB', { timeZone: 'UTC', day: '2-digit', month: 'long', year: 'numeric' });
}
function weekendParticipants(race) {
  const source = race.results?.length ? race.results :
    race.sprintResults?.length ? race.sprintResults : rows;
  const seen = new Set();
  return source.filter(driver => {
    if (!driver.driverId || seen.has(driver.driverId)) return false;
    seen.add(driver.driverId);
    return true;
  }).slice(0, 24);
}
function demoMillis(race, sessionName, position, phase = 0) {
  const base = 75500 + (Number(race.round) * 1237 % 19500);
  const session = [...sessionName].reduce((n, c) => n + c.charCodeAt(0), 0);
  return base + (session % 1100) + position * 154 +
    (position * position % 13) * 14 - phase * 810;
}
function lapTime(millis) {
  const wholeMinutes = Math.floor(millis / 60000);
  const seconds = ((millis % 60000) / 1000).toFixed(3).padStart(6, '0');
  return wholeMinutes + ':' + seconds;
}
function sessionTable(headers) {
  const [result, body] = table(headers);
  result.classList.add('f1-session-table');
  const wrap = elt('div', 'f1-session-table-wrap');
  wrap.append(result);
  return { wrap, body };
}
function weekendTeam(race, driver, isSprint = false) {
  const sources = isSprint ? [race.sprintResults, race.results] : [race.results, race.sprintResults];
  for (const source of sources) {
    const match = source?.find(item => item.driverId === driver.driverId && item.constructorName);
    if (match) return match.constructorName;
  }
  if (driver.constructorName) return driver.constructorName;
  if (driver.constructorId) return teamName(driver.constructorId);
  return '–';
}
// Keep the colour tied to the selected weekend rather than the driver's
// current championship team (drivers can switch teams during a season).
const SESSION_TEAM_ALIASES = {
  redbullracing: 'red_bull', redbull: 'red_bull',
  racingbulls: 'rb', rbf1team: 'rb', visacashappracingbulls: 'rb',
  mercedesamg: 'mercedes', mercedesamgpetronasf1team: 'mercedes',
  scuderiaferrari: 'ferrari', mclarenf1team: 'mclaren',
  astonmartinf1team: 'aston_martin', alpinef1team: 'alpine',
  williamsracing: 'williams', haasf1team: 'haas', moneygramhaasf1team: 'haas',
  audif1team: 'audi', cadillacf1team: 'cadillac',
  kicksauber: 'sauber', stakef1teamkicksauber: 'sauber'
};
function sessionTeamColor(race, driver, isSprint = false) {
  const sources = isSprint ? [race.sprintResults, race.results] : [race.results, race.sprintResults];
  const normalise = name => String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const fromName = name => {
    const key = normalise(name);
    if (!key) return null;
    const known = season.constructors?.find(team => normalise(team.name) === key);
    const id = known?.constructorId || SESSION_TEAM_ALIASES[key] ||
      Object.keys(PALETTE).find(id => normalise(id) === key);
    return PALETTE[id] || null;
  };
  if (driver.constructorId && PALETTE[driver.constructorId]) return PALETTE[driver.constructorId];
  const sessionColour = fromName(driver.constructorName);
  if (sessionColour) return sessionColour;
  for (const source of sources) {
    const match = source?.find(item => item.driverId === driver.driverId);
    if (match) {
      const colour = PALETTE[match.constructorId] || fromName(match.constructorName);
      if (colour) return colour;
    }
  }
  return null;
}
function tintSessionRow(row, race, driver, isSprint = false) {
  const colour = sessionTeamColor(race, driver, isSprint);
  if (!colour) return;
  row.classList.add('f1-session-team-tint');
  row.style.setProperty('--session-team-color', colour);
}
function sessionTitle(panel, label, demo) {
  // card() already creates an h2; add an unambiguous demo label beside it.
  const heading = elt('div', 'f1-session-heading');
  const title = panel.querySelector('h2');
  heading.append(title);
  if (demo) heading.append(elt('span', 'f1-demo-badge', 'DEMO'));
  panel.prepend(heading);
}
function raceFinishGap(item, winner) {
  const status = String(item.status || '').trim();
  const pos = String(item.positionText ?? item.position ?? '');
  const laps = Number.isInteger(item.lapsCompleted) && item.lapsCompleted >= 0 ? item.lapsCompleted : null;
  if (/^(did not start|dns|withdrawn)$/i.test(status)) return /^withdrawn$/i.test(status) ? 'WD' : 'DNS';
  if (/^(disqualified|dsq)$/i.test(status) || pos === 'D') return 'DSQ';
  if (pos === 'R' || /^(retired|dnf|did not finish)$/i.test(status)) {
    if (laps === null) return 'DNF';
    if (Number.isInteger(winner?.lapsCompleted) && laps >= winner.lapsCompleted) return 'DNF · ' + laps + ' laps completed';
    return 'DNF · Lap ' + (laps + 1) + '*';
  }
  if (!/^\d+$/.test(pos)) {
    const labels = { E: 'EXC', W: 'WD', F: 'DNQ', N: 'NC' };
    return labels[pos] || status || '–';
  }
  if (Number(item.position) === 1) return item.finishTime || '–';
  if (/^\+?\s*\d+\s+laps?$/i.test(status)) return status.startsWith('+') ? status : '+' + status;
  if (laps !== null && Number.isInteger(winner?.lapsCompleted) && winner.lapsCompleted > laps) {
    const deficit = winner.lapsCompleted - laps;
    return '+' + deficit + (deficit === 1 ? ' lap' : ' laps');
  }
  if (item.finishTime && /^\+/.test(item.finishTime)) return item.finishTime;
  if (Number.isFinite(item.finishMillis) && Number.isFinite(winner?.finishMillis) &&
      item.finishMillis >= winner.finishMillis) {
    return '+' + ((item.finishMillis - winner.finishMillis) / 1000).toFixed(3) + 's';
  }
  return status && !/^finished$/i.test(status) ? status : '–';
}
function resultSession(race, isSprint = false) {
  const title = isSprint ? 'Sprint race' : 'Race';
  const panel = card(title, 'f1-session-result');
  sessionTitle(panel, title, false);
  const items = isSprint ? race.sprintResults : race.results;
  panel.append(elt('p', 'f1-muted f1-session-meta', isSprint ?
    'Recorded sprint result' : 'Recorded race result'));
  if (!items?.length) {
    panel.append(elt('p', 'f1-muted', 'No result recorded yet.'));
    return panel;
  }
  const { wrap, body } = sessionTable(['#', 'Driver', 'Team', 'Time / Gap', 'Pts']);
  const winner = items.find(item => Number(item.position) === 1);
  wrap.firstElementChild.classList.add('f1-session-full-names');
  for (const item of items) {
    const tr = elt('tr');
    const position = item.positionText || item.position || '–';
    const gap = raceFinishGap(item, winner);
    const gapCell = elt('td', 'f1-session-time', gap);
    if (Number.isInteger(item.lapsCompleted) && item.lapsCompleted >= 0) {
      gapCell.title = item.lapsCompleted + ' completed laps' +
        (gap.endsWith('*') ? ' · Estimated retirement lap (completed laps + 1)' : '');
    }
    tr.append(td(position), td(item.name || item.driverId), td(item.constructorName || '–'),
      gapCell, td(number(item.points)));
    tr.children[1].classList.add('f1-session-name');
    tr.children[1].title = item.name || '';
    tintSessionRow(tr, race, item, isSprint);
    tr.children[2].classList.add('f1-session-team');
    tr.children[2].title = (item.constructorName || '') + (item.status ? ' · ' + item.status : '');
    body.append(tr);
  }
  panel.append(wrap);
  if (items.some(item => raceFinishGap(item, winner).endsWith('*'))) {
    panel.append(elt('p', 'f1-card-note', '* Estimated retirement lap: completed laps + 1. Hover over the gap to see completed laps.'));
  }
  return panel;
}
function demoSession(race, name) {
  const qualifying = name === 'Qualifying' || name === 'Sprint-Qualifying';
  const panel = card(name, 'f1-demo-session');
  sessionTitle(panel, name, true);
  panel.append(elt('p', 'f1-muted f1-session-meta', 'Example times – not actual session results'));
  const drivers = weekendParticipants(race);
  if (!drivers.length) {
    panel.append(elt('p', 'f1-muted', 'No driver data available.'));
    return panel;
  }
  // Reproducible fictitious positions and lap times; never modify real results.
  const ranked = drivers.map((d, index) => ({
    driver: d,
    order: (index * 37 + Number(race.round) * 23 +
      name.length * 17) % 997
  })).sort((a, b) => a.order - b.order);
  const shortColumn = name !== 'Qualifying' && name !== 'Sprint-Qualifying';
  const headers = qualifying ?
    ['#', 'Driver', 'Team', name === 'Qualifying' ? 'Q1' : 'SQ1',
      name === 'Qualifying' ? 'Q2' : 'SQ2',
      name === 'Qualifying' ? 'Q3' : 'SQ3'] :
    ['#', 'Driver', 'Time', 'Gap'];
  const { wrap, body } = sessionTable(headers);
  if (qualifying) wrap.firstElementChild.classList.add('f1-session-full-names');
  ranked.forEach((entry, i) => {
    const tr = elt('tr');
    const fullName = entry.driver.name || entry.driver.driverId;
    const label = shortColumn ? (entry.driver.shortName || entry.driver.familyName || fullName) :
      fullName;
    const nameCell = td(label);
    nameCell.classList.add('f1-session-name');
    nameCell.title = fullName;
    tintSessionRow(tr, race, entry.driver, name === 'Sprint-Qualifying');
    tr.append(td(i + 1), nameCell);
    if (qualifying) {
      tr.append(elt('td', 'f1-session-team', weekendTeam(race, entry.driver, name === 'Sprint-Qualifying')));
      for (let phase = 0; phase < 3; phase++) {
        const cutoff = phase === 0 ? ranked.length : phase === 1 ? 15 : 10;
        tr.append(td(i < cutoff ? lapTime(demoMillis(race, name, i, phase)) : '–'));
      }
    } else {
      const fastest = demoMillis(race, name, 0);
      tr.append(td(lapTime(demoMillis(race, name, i))),
        td(i === 0 ? '–' : '+' + ((demoMillis(race, name, i) - fastest) / 1000).toFixed(3)));
    }
    body.append(tr);
  });
  panel.append(wrap);
  return panel;
}
function qualifyingSession(race, name) {
  // For other seasons, keep the existing demo until their import is enabled.
  if (Number(season.year) !== 2026) return demoSession(race, name);
  const panel = card(name, 'f1-qualifying-session');
  sessionTitle(panel, name, false);
  const session = race.qualifyingSessions?.[name];
  if (!session?.results?.length) {
    panel.append(elt('p', 'f1-muted f1-session-meta',
      'OpenF1 · Qualifying result not available yet'));
    return panel;
  }
  panel.append(elt('p', 'f1-muted f1-session-meta',
    'OpenF1 · Official session classification and best segment times'));
  const isSprint = name === 'Sprint-Qualifying';
  const headings = isSprint ? ['#', 'Driver', 'Team', 'SQ1', 'SQ2', 'SQ3'] :
    ['#', 'Driver', 'Team', 'Q1', 'Q2', 'Q3'];
  const { wrap, body } = sessionTable(headings);
  wrap.firstElementChild.classList.add('f1-session-full-names');
  for (const result of session.results) {
    const tr = elt('tr');
    const driverName = result.name || result.shortName || 'Driver #' + result.driverNumber;
    const nameCell = td(driverName);
    nameCell.classList.add('f1-session-name');
    nameCell.title = driverName;
    tintSessionRow(tr, race, result, isSprint);
    tr.append(td(result.position ?? result.status ?? '–'), nameCell,
      elt('td', 'f1-session-team', weekendTeam(race, result, isSprint)));
    for (const key of ['q1', 'q2', 'q3']) {
      const time = result[key];
      tr.append(td(time > 0 ? lapTime(Math.round(time * 1000)) : '–'));
    }
    body.append(tr);
  }
  panel.append(wrap);
  return panel;
}

function practiceSession(race, name) {
  // Initial rollout: OpenF1 practice results only for the 2026 championship.
  if (Number(season.year) !== 2026) return demoSession(race, name);
  const panel = card(name, 'f1-practice-session');
  sessionTitle(panel, name, false);
  const session = race.practiceSessions?.[name];
  if (!session?.results?.length) {
    panel.append(elt('p', 'f1-muted f1-session-meta',
      'OpenF1 · ' + (session ? 'Result not available yet' : 'No practice data recorded yet')));
    return panel;
  }
  panel.append(elt('p', 'f1-muted f1-session-meta', 'OpenF1 · Fastest laps'));
  const { wrap, body } = sessionTable(['#', 'Driver', 'Time', 'Gap', 'Laps']);
  for (const result of session.results) {
    const tr = elt('tr');
    const driverName = result.name || result.shortName || String(result.driverNumber);
    const short = result.shortName || driverName;
    const nameCell = td(short);
    nameCell.classList.add('f1-session-name');
    nameCell.title = driverName;
    tintSessionRow(tr, race, result);
    const gap = typeof result.gap === 'number' ?
      (result.gap === 0 ? '–' : '+' + result.gap.toFixed(3)) :
      result.gap || '–';
    tr.append(td(result.position ?? '–'), nameCell,
      td(result.time > 0 ? lapTime(Math.round(result.time * 1000)) : '–'),
      td(gap), td(result.laps ?? '–'));
    body.append(tr);
  }
  panel.append(wrap);
  return panel;
}


function panelFunChampionship(type) {
  const { completed, scheduled, rows: standings } = funSessionChampionship(season, type);
  const panel = card(type + ' · Unofficial Championship', 'f1-fun-championship');
  const recordedLabel = type === 'Qualifying' ? 'qualifying sessions' : 'practice sessions';
  panel.append(elt('p', 'f1-muted f1-fun-summary',
    completed + ' of ' + scheduled + ' ' + recordedLabel + ' scored'));

  if (!completed) {
    panel.append(elt('p', 'f1-muted f1-fun-empty',
      type === 'Qualifying'
        ? 'No actual qualifying results imported yet. Standings are calculated automatically after the data import.'
        : 'No actual ' + type + ' results available for this season yet.'));
    return panel;
  }

  const [standingsTable, body] = table(['#', 'Driver', 'S', 'P1', 'Pts', 'Δ 1.']);
  standingsTable.classList.add('f1-fun-table');
  standingsTable.tHead.rows[0].cells[2].title = 'Number of scored session appearances';
  standingsTable.tHead.rows[0].cells[3].title = 'Number of first-place finishes';
  standingsTable.tHead.rows[0].cells[5].title = 'Points behind the leader';
  const currentDrivers = new Map(rows.map(d => [d.driverId, d]));

  for (const item of standings) {
    const tr = elt('tr');
    if (item.position >= 1 && item.position <= 3)
      tr.classList.add(['zone-gold', 'zone-silver', 'zone-bronze'][item.position - 1]);
    const known = currentDrivers.get(item.driverId);
    const nameCell = td('');
    const driver = elt('span', 'f1-fun-driver');
    const teamId = known?.currentConstructorId || item.currentConstructorId;
    if (teamId) {
      const badge = teamBadge(teamId);
      badge.classList.add('f1-fun-team-badge');
      driver.append(badge);
    }
    const name = elt('span', 'f1-fun-driver-name', item.name);
    name.title = item.name;
    driver.append(name);
    nameCell.append(driver);

    tr.append(td(item.position), nameCell, td(item.starts), td(item.wins),
      td(number(item.points)), td(item.gapLeader ? '−' + number(item.gapLeader) : '–'));
    if (known) {
      addFocus(tr, item.driverId);
      if (focusId === item.driverId) tr.classList.add('f1-focused');
    }
    body.append(tr);
  }
  const viewport = elt('div', 'f1-fun-table-wrap');
  viewport.append(standingsTable);
  panel.append(viewport);
  return panel;
}

function renderSeason() {
  content.className = 'f1-detail-grid f1-view-season';
  const heading = elt('div', 'f1-gp-heading f1-season-heading');
  const headingText = elt('div', 'f1-gp-heading-text');
  headingText.append(elt('h2', '', 'Season ' + season.year));
  const nav = elt('nav', 'f1-gp-card-nav f1-season-card-nav');
  nav.setAttribute('aria-label', 'Season card navigation');
  heading.append(headingText, nav);

  function addCard(key, label, panel, container) {
    panel.id = 'f1-season-card-' + key;
    panel.classList.add('f1-gp-navigable');
    const control = elt('div', 'f1-gp-card-control');
    const link = elt('a', 'f1-gp-card-link', label);
    link.href = '#' + panel.id;
    link.title = 'Jump to ' + label;
    link.addEventListener('click', event => {
      event.preventDefault();
      jumpToF1Card(panel);
    });
    control.append(link);
    nav.append(control);
    container.append(panel);
  }

  const columns = elt('div', 'f1-season-columns');
  const left = elt('div', 'f1-season-column');
  const right = elt('div', 'f1-season-column');
  addCard('drivers', 'Drivers’ Championship', panelStandings('drivers'), left);
  addCard('constructors', 'Constructors’ Championship', panelStandings('constructors'), left);
  addCard('points', 'Points progression', panelChart(), right);
  addCard('weekends', 'Points per race weekend', panelMatrix(), right);
  columns.append(left, right);
  content.append(heading, columns,
    elt('h2', 'f1-season-extra-title', 'Unofficial Championships'),
    elt('p', 'f1-muted f1-season-extra-info',
      'Separate standings for FP1, FP2, FP3 and qualifying · Points per session: 25–18–15–12–10–8–6–4–2–1 · No official championship points.'));
  const extra = elt('div', 'f1-season-extra');
  for (const name of ['FP1', 'FP2', 'FP3', 'Qualifying']) {
    addCard(name.toLowerCase(), name + ' Championship', panelFunChampionship(name), extra);
  }
  content.append(extra);
  if (Number(season.year) >= 2026) {
    addCard('predictions', 'P1 Predictions', predictionSeason(season, race => {
      selectedRound = Number(race.round);
      updateAddress();
      render();
      const panel = content.querySelector('.p1-predictions');
      if (panel && !panel.hidden) jumpToF1Card(panel);
    }), content);
  }
  if (season.year <= 1990) {
    content.append(elt('p', 'f1-history-note',
      'Historical scoring rule: Until 1990, dropped results could apply. The line chart shows cumulative race points earned; championship standings use official points.'));
  }
}
// One preference per card type, shared across race weekends. Toggling a
// panel never recreates its DOM, so unsaved prediction inputs remain intact.
const GP_VISIBILITY_KEY = 'personalSportTracker.f1.gpCardVisibility.v1';
const gpVisibility = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(GP_VISIBILITY_KEY) || '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  } catch { return {}; }
})();
function rememberGpVisibility(key, visible) {
  gpVisibility[key] = visible;
  try { localStorage.setItem(GP_VISIBILITY_KEY, JSON.stringify(gpVisibility)); }
  catch { /* The preference still works for the current page. */ }
}
function jumpToF1Card(panel) {
  const title = panel.querySelector('h2') || panel;
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
  const header = document.querySelector('.f1-detail__header');
  const offset = (header?.getBoundingClientRect().height || 0) + 12;
  const top = window.scrollY + panel.getBoundingClientRect().top - offset;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: Math.max(0, top), behavior: reducedMotion ? 'instant' : 'smooth' });
}
function renderGrandPrix(race) {
  content.className = 'f1-detail-grid f1-view-grand-prix';
  const heading = elt('div', 'f1-gp-heading');
  const headingText = elt('div', 'f1-gp-heading-text');
  headingText.append(elt('h2', '', race.name),
    elt('p', 'f1-muted', venueName(race) + ' · ' + race.country +
      ' · ' + weekendDate(race.date) + (race.sprintDate ? ' · Sprint weekend' : '')));
  const nav = elt('nav', 'f1-gp-card-nav');
  nav.setAttribute('aria-label', 'Race weekend card navigation');
  heading.append(headingText, nav);

  const grid = elt('div', 'f1-gp-grid');
  const sprint = Boolean(race.sprintDate);
  const items = [
    { key: 'race', label: 'Race', panel: resultSession(race) },
    { key: 'qualifying', label: 'Qualifying', panel: qualifyingSession(race, 'Qualifying') },
    { key: 'weekend', label: 'Race Weekend', panel: weekendInfo(season, race) },
    { key: 'fp1', label: 'FP1', panel: practiceSession(race, 'FP1') },
    sprint
      ? { key: 'sprint-qualifying', label: 'Sprint Qualifying', panel: qualifyingSession(race, 'Sprint-Qualifying') }
      : { key: 'fp2', label: 'FP2', panel: practiceSession(race, 'FP2') },
    sprint
      ? { key: 'sprint', label: 'Sprint', panel: resultSession(race, true) }
      : { key: 'fp3', label: 'FP3', panel: practiceSession(race, 'FP3') }
  ];
  items.forEach(item => grid.append(item.panel));
  content.append(heading, grid);
  if (Number(season.year) >= 2026) {
    const panel = predictionWeekend(season, race);
    items.push({ key: 'predictions', label: 'P1 Predictions', panel });
    content.append(panel);
  }
  const empty = elt('p', 'f1-muted f1-gp-empty', 'All cards are hidden. Use the toggles or select a card name to show it again.');
  empty.setAttribute('role', 'status');
  content.append(empty);

  function updateGrid() {
    const count = items.filter(item => item.panel.parentElement === grid && !item.panel.hidden).length;
    grid.hidden = count === 0;
    grid.style.setProperty('--gp-visible-columns', String(Math.max(1, count)));
    empty.hidden = items.some(item => !item.panel.hidden);
  }
  for (const { key, label, panel } of items) {
    panel.id = 'f1-gp-card-' + key;
    panel.classList.add('f1-gp-navigable');
    const control = elt('div', 'f1-gp-card-control');
    const link = elt('a', 'f1-gp-card-link', label);
    link.href = '#' + panel.id;
    link.title = 'Jump to ' + label;
    const toggle = elt('button', 'f1-gp-card-toggle');
    toggle.type = 'button';
    toggle.setAttribute('role', 'switch');
    toggle.setAttribute('aria-label', 'Show ' + label);
    toggle.setAttribute('aria-controls', panel.id);
    toggle.append(elt('span', 'f1-gp-toggle-thumb'));
    function setVisible(visible, persist = true) {
      panel.hidden = !visible;
      toggle.setAttribute('aria-checked', String(visible));
      toggle.title = (visible ? 'Hide ' : 'Show ') + label;
      control.classList.toggle('is-hidden', !visible);
      if (persist) rememberGpVisibility(key, visible);
      updateGrid();
    }
    toggle.addEventListener('click', () => setVisible(panel.hidden));
    link.addEventListener('click', event => {
      event.preventDefault();
      if (panel.hidden) setVisible(true);
      jumpToF1Card(panel);
    });
    control.append(link, toggle);
    nav.append(control);
    setVisible(gpVisibility[key] !== false, false);
  }
  updateGrid();
}

function render() {
  if (!season) return;
  renderGPNav();
  disposeSeasonChart?.();
  disposeSeasonChart = null;
  content.replaceChildren();
  const race = selectedRound === null ? null :
    season.races.find(r => Number(r.round) === selectedRound);
  if (race) renderGrandPrix(race);
  else renderSeason();
  // Restore the matrix position after driver selection / chart rerenders.
  const matrixViewport = content.querySelector('.f1-matrix-viewport');
  if (matrixViewport) matrixViewport.scrollLeft = matrixScrollLeft;
  status.textContent = '';
  const completed = season.races.filter(r => r.results?.length).length;
  info.textContent = completed + ' / ' + season.races.length + ' GP · ' +
    (season.complete ? 'Season complete' : 'Season in progress');
}
async function loadSeason(year, requestedRound = null) {
  const token = ++seasonLoadToken;
  status.textContent = 'Season ' + year + ' loading …';
  disposeSeasonChart?.();
  disposeSeasonChart = null;
  content.replaceChildren();
  try {
    const data = await loadJson('./data/f1/' + year + '.json');
    if (token !== seasonLoadToken) return;
    if (!Array.isArray(data.races)) throw new Error('Invalid data format.');
    season = data;
    rows = allDrivers(season);
    shown = new Set(rows.map(row => row.driverId));
    focusId = null;
    chartZoom = 100;
    matrixScrollLeft = 0;
    selectedRound = data.races.some(r => Number(r.round) === Number(requestedRound)) && requestedRound !== null ?
      Number(requestedRound) : null;
    updateAddress();
    render();
  } catch (error) {
    if (token !== seasonLoadToken) return;
    console.error(error);
    status.textContent = 'Season ' + year + ' could not be loaded. Please try again after the next data update.';
  }
}
async function start() {
  try {
    const index = await loadJson('./data/f1/seasons.json');
    const years = index.available ?? [];
    if (!years.length) {
      status.textContent = 'No F1 seasons imported yet. The next GitHub Actions run will prepare the data.';
      return;
    }
    picker.replaceChildren(...years.map(year => {
      const option = elt('option', '', year);
      option.value = String(year);
      return option;
    }));
    const requested = Number(new URLSearchParams(location.search).get('season'));
    const year = years.includes(requested) ? requested : years[0];
    picker.value = String(year);
    picker.addEventListener('change', () => loadSeason(Number(picker.value)));
    const roundParam = new URLSearchParams(location.search).get('round');
    await loadSeason(year, roundParam === null ? null : Number(roundParam));
  } catch (error) {
    console.error(error);
    status.textContent = 'Could not load the season index. Please try again after the next data update.';
  }
}
start();
