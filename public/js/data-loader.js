export async function loadJson(path) {
  const response = await fetch(path, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Could not load data (${response.status}).`);
  }
  return response.json();
}
