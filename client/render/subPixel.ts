/**
 * Where inside the pixel each blended draw looks, from -0.5 to 0.5.
 *
 * The first four are a rotated grid: every one on its own row and its own column,
 * which is what smooths the near-horizontal and near-vertical edges people notice.
 * Further draws fill the gaps evenly.
 */
const GRID: readonly (readonly [number, number])[] = [[-.125, -.375], [.375, -.125], [-.375, .125], [.125, .375]];

export function subPixel(index: number): readonly [number, number] {
  if (index < GRID.length) return GRID[index];
  return [(index * .7548776662) % 1 - .5, (index * .5698402910) % 1 - .5];
}
