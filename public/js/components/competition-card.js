function row(cells, className = '') {
  const tr = document.createElement('tr');
  if (className) tr.className = className;

  for (const value of cells) {
    const td = document.createElement('td');

    if (value instanceof Node) {
      td.append(value);
    } else {
      td.textContent = value;
    }

    tr.append(td);
  }
  return tr;
}

function createTable(headers, rows, className = '') {
  const table = document.createElement('table');
  if (className) table.className = className;

  const thead = document.createElement('thead');
  const headerRow = document.createElement('tr');

  for (const header of headers) {
    const th = document.createElement('th');
    th.textContent = header;
    headerRow.append(th);
  }

  thead.append(headerRow);
  const tbody = document.createElement('tbody');

  for (const item of rows) {
    if (Array.isArray(item)) {
      tbody.append(row(item));
    } else {
      tbody.append(row(item.cells, item.className ?? ''));
    }
  }

  table.append(thead, tbody);
  return table;
}

function createPanel(title, content, className = '') {
  const panel = document.createElement('section');
  panel.className = `competition-panel ${className}`.trim();

  const heading = document.createElement('h3');
  heading.textContent = title;
  panel.append(heading, content);
  return panel;
}

function footballHighlightClass(data, position) {
  const highlight = (data.tableHighlights ?? []).find(item =>
    position >= Number(item.from) && position <= Number(item.to)
  );

  return highlight ? `zone-${highlight.type}` : '';
}

function f1PodiumClass(position) {
  if (position === 1) return 'zone-gold';
  if (position === 2) return 'zone-silver';
  if (position === 3) return 'zone-bronze';
  return '';
}

function formatDateTime(value) {
  if (!value) return 'Date TBC';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function formatDate(value) {
  if (!value) return 'Date TBC';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
}

function placeholder(text) {
  const p = document.createElement('p');
  p.className = 'panel-placeholder';
  p.textContent = text;
  return p;
}

function createMatchday(matchday, { showResult = false, emptyText = 'No matchday available.' } = {}) {
  if (!matchday?.matches?.length) {
    return placeholder(emptyText);
  }

  const wrapper = document.createElement('div');
  wrapper.className = 'fixture-list';

  const name = document.createElement('p');
  name.className = 'matchday-name';
  name.textContent = matchday.groupOrderId != null ? `Matchday ${matchday.groupOrderId}` : String(matchday.groupName ?? '').replace(/(\d+)\.\s*Spieltag/i, 'Matchday $1').replace(/Spieltag\s*(\d+)/i, 'Matchday $1');
  wrapper.append(name);

  for (const match of matchday.matches) {
    const item = document.createElement('div');
    item.className = 'fixture-item';

    const teams = document.createElement('div');
    teams.className = 'fixture-teams';

    const home = document.createElement('span');
    home.className = 'fixture-team fixture-team--home';
    home.textContent = match.homeShortName || match.homeTeam;
    home.title = match.homeTeam || home.textContent;

    const middle = document.createElement('strong');
    middle.className = 'fixture-score';
    if (match.finished && match.result) {
      middle.textContent = `${match.result.home}:${match.result.away}`;
    } else {
      middle.textContent = '–';
    }

    const away = document.createElement('span');
    away.className = 'fixture-team';
    away.textContent = match.awayShortName || match.awayTeam;
    away.title = match.awayTeam || away.textContent;

    teams.append(home, middle, away);

    const time = document.createElement('time');
    time.className = 'fixture-time';
    time.dateTime = match.date ?? '';
    time.textContent = showResult ? formatDate(match.date) : formatDateTime(match.date);

    item.append(teams, time);
    wrapper.append(item);
  }

  return wrapper;
}


function createGoalsCell(goalsFor, goalsAgainst) {
  const score = document.createElement('span');
  score.className = 'goals-score';

  const goalsForEl = document.createElement('span');
  goalsForEl.className = 'goals-score__for';
  goalsForEl.textContent = goalsFor;

  const separator = document.createElement('span');
  separator.className = 'goals-score__separator';
  separator.textContent = ':';

  const goalsAgainstEl = document.createElement('span');
  goalsAgainstEl.className = 'goals-score__against';
  goalsAgainstEl.textContent = goalsAgainst;

  score.append(goalsForEl, separator, goalsAgainstEl);
  return score;
}


function createFootballTeamCell(team) {
  const wrapper = document.createElement('span');
  wrapper.className = 'football-team-name';
  wrapper.title = team.name;

  const full = document.createElement('span');
  full.className = 'football-team-name__full';
  full.textContent = team.name;

  const short = document.createElement('span');
  short.className = 'football-team-name__short';
  short.textContent = team.shortName || team.name;

  wrapper.append(full, short);
  return wrapper;
}

function footballContent(data) {
  const layout = document.createElement('div');
  layout.className = 'competition-layout competition-layout--football';

  const standings = createTable(
    ['#', 'Team', 'Pld', 'Pts', 'GD', 'Goals'],
    data.standings.map(team => ({
      cells: [
        team.position,
        createFootballTeamCell(team),
        team.played,
        team.points,
        team.goalDifference > 0 ? `+${team.goalDifference}` : team.goalDifference,
        createGoalsCell(team.goalsFor, team.goalsAgainst)
      ],
      className: footballHighlightClass(data, team.position)
    })),
    'football-standings-table'
  );

  layout.append(
    createPanel('Standings', standings, 'competition-panel--standings'),
    createPanel(
      'Previous matchday',
      createMatchday(data.lastMatchday, {
        showResult: true,
        emptyText: 'No completed matchday yet.'
      }),
      'competition-panel--matchday'
    ),
    createPanel(
      'Current matchday',
      createMatchday(data.currentMatchday, {
        showResult: false,
        emptyText: 'No matchday currently scheduled.'
      }),
      'competition-panel--matchday'
    ),
    createPanel(
      'Next matchday',
      createMatchday(data.nextMatchday, {
        showResult: false,
        emptyText: 'No further matchdays scheduled.'
      }),
      'competition-panel--matchday'
    )
  );

  return layout;
}

function f1DriversStandings(data) {
  return createTable(
    ['#', 'Driver', 'Pts'],
    data.drivers.map(driver => ({
      cells: [driver.position, driver.name, driver.points],
      className: f1PodiumClass(driver.position)
    }))
  );
}

function f1ConstructorsStandings(data) {
  return createTable(
    ['#', 'Team', 'Pts'],
    data.constructors.map(team => {
      const teamLabel = document.createElement('span');
      teamLabel.className = 'constructor-team';

      const teamName = document.createElement('span');
      teamName.className = 'constructor-team__name';
      teamName.textContent = team.name;
      teamLabel.append(teamName);

      if (team.currentDrivers?.length) {
        const drivers = document.createElement('span');
        drivers.className = 'constructor-team__drivers';
        drivers.textContent = `(${team.currentDrivers.join(', ')})`;
        teamLabel.append(drivers);
      }

      return {
        cells: [team.position, teamLabel, team.points],
        className: f1PodiumClass(team.position)
      };
    })
  );
}

function f1LastRace(data) {
  if (!data.lastRace) return placeholder('No race result available yet.');

  const wrapper = document.createElement('div');
  wrapper.className = 'race-summary';

  const meta = document.createElement('p');
  meta.className = 'event-name';
  meta.textContent = `${data.lastRace.name} · ${formatDate(data.lastRace.date)}`;
  wrapper.append(meta);

  wrapper.append(createTable(
    ['#', 'Driver', 'Team'],
    data.lastRace.results.map(result => ({
      cells: [result.position, result.driverName, result.constructorName],
      className: f1PodiumClass(result.position)
    })),
    'race-results-table'
  ));

  return wrapper;
}

function f1NextRace(data) {
  if (!data.nextRace) return placeholder('No further races this season.');

  const wrapper = document.createElement('div');
  wrapper.className = 'next-event';

  const name = document.createElement('p');
  name.className = 'event-name';
  name.textContent = data.nextRace.name;

  const date = document.createElement('p');
  date.className = 'event-detail';
  date.textContent = formatDateTime(data.nextRace.date);

  const location = document.createElement('p');
  location.className = 'event-detail';
  location.textContent = [data.nextRace.circuit, data.nextRace.locality, data.nextRace.country]
    .filter(Boolean)
    .join(' · ');

  wrapper.append(name, date);
  if (location.textContent) wrapper.append(location);

  if (data.nextRace.hasSprint) {
    const sprint = document.createElement('p');
    sprint.className = 'event-badge';
    sprint.textContent = data.nextRace.sprintDate
      ? `Sprint · ${formatDateTime(data.nextRace.sprintDate)}`
      : 'Sprint weekend';
    wrapper.append(sprint);
  }

  return wrapper;
}

function f1Content(data) {
  const layout = document.createElement('div');
  layout.className = 'competition-layout competition-layout--f1';

  layout.append(
    createPanel("Drivers' Championship", f1DriversStandings(data), 'competition-panel--f1-drivers'),
    createPanel('Previous race', f1LastRace(data), 'competition-panel--f1-last-race'),
    createPanel('Next race', f1NextRace(data), 'competition-panel--f1-next-race'),
    createPanel("Constructors' Championship", f1ConstructorsStandings(data), 'competition-panel--f1-constructors')
  );

  return layout;
}

export function createCompetitionCard(meta, data) {
  const article = document.createElement('article');
  article.className = 'competition-card';

  const header = document.createElement('header');
  const title = document.createElement('h2');
  title.textContent = meta.id === 'f1' ? 'Formula 1' : meta.name;

  const source = document.createElement('p');
  source.className = 'card-meta';
  const updated = data.competition?.lastUpdated
    ? new Date(data.competition.lastUpdated).toLocaleString('en-GB')
    : 'unknown';
  source.textContent = `Updated: ${updated}`;

  header.append(title, source);
  if (meta.id === 'f1' || ['bundesliga', 'bundesliga2', 'liga3', 'champions-league'].includes(meta.id)) {
    const detailsLink = document.createElement('a');
    detailsLink.className = 'header-button f1-detail-link';
    detailsLink.href = meta.id === 'f1'
      ? './details.html'
      : './football-details.html?league=' + encodeURIComponent(meta.id);
    detailsLink.textContent = meta.id === 'f1' ? 'F1 details' : 'League details';
    header.append(detailsLink);
  }
  article.append(header);

  const content = document.createElement('div');
  content.className = 'table-wrap';
  content.append(meta.sport === 'motorsport' ? f1Content(data) : footballContent(data));
  article.append(content);

  return article;
}
