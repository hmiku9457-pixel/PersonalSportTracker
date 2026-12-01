import { loadJson } from './data-loader.js';
import { createCompetitionCard } from './components/competition-card.js';

const grid = document.querySelector('#competition-grid');
const status = document.querySelector('#status');

async function start() {
  try {
    const manifest = await loadJson('./data/manifest.json');

    if (!manifest.competitions.length) {
      status.textContent = 'No sports data available yet. Run the update script first.';
      return;
    }

    const results = await Promise.all(
      manifest.competitions.map(async meta => ({
        meta,
        data: await loadJson(`./${meta.file}`)
      }))
    );

    grid.replaceChildren(...results.map(({ meta, data }) => createCompetitionCard(meta, data)));
    status.textContent = `Data last generated: ${new Date(manifest.generatedAt).toLocaleString('en-GB')}`;
  } catch (error) {
    console.error(error);
    status.textContent = 'Could not load sports data.';
  }
}

start();
