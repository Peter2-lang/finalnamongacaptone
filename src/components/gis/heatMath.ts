/** Pure helpers for the density heatmap (no Leaflet / DOM, so they can be unit-tested). */
export const HEAT_GRADIENT: [number, string][] = [
  [0.0, 'rgba(37, 99, 235, 0)'],
  [0.06, 'rgba(37, 99, 235, 0.55)'],
  [0.15, 'rgb(37, 99, 235)'],
  [0.35, 'rgb(6, 182, 212)'],
  [0.55, 'rgb(132, 204, 22)'],
  [0.72, 'rgb(250, 204, 21)'],
  [0.86, 'rgb(249, 115, 22)'],
  [1.0, 'rgb(220, 38, 38)'],
];

/** CSS gradient for the legend, from the same stops as the map. */
export const HEAT_GRADIENT_CSS = `linear-gradient(to right, ${HEAT_GRADIENT.map(([stop, color]) => `${color} ${Math.round(stop * 100)}%`).join(', ')})`;

/**
 * Densest value a single location reaches: points are summed into grid cells one radius wide
 * (a cheap stand-in for the true kernel peak), so one barangay with many farms in one place
 * is red while scattered single pigs stay blue.
 */
export function peakCellWeight(points: { x: number; y: number; weight: number }[], cellSize: number): number {
  const cells = new Map<string, number>();
  let peak = 0;
  for (const point of points) {
    const key = `${Math.floor(point.x / cellSize)}:${Math.floor(point.y / cellSize)}`;
    const value = (cells.get(key) || 0) + point.weight;
    cells.set(key, value);
    if (value > peak) peak = value;
  }
  return peak;
}

