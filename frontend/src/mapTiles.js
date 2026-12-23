import L from 'leaflet';

/** OpenStreetMap as the ground of every map; onError reports tiles that did not load. */
export function addTiles(map, onError) {
  const tiles = L.tileLayer(process.env.REACT_APP_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    maxZoom: 19,
    keepBuffer: 0,
    updateWhenIdle: true,
    // Browser caching and a normal Referer follow the OSM tile usage policy.
    referrerPolicy: 'strict-origin-when-cross-origin',
  });
  tiles.on('tileerror', onError);
  tiles.addTo(map);
  return tiles;
}
