import { offsetToAxial } from '../../src/core/hex';
import type { HexCoord } from '../../src/core/types';

/**
 * M5-E1: the Spire board is a hexagon centered at offset (10,10) of a 21x21 grid. Legacy tests were
 * written against the old 11x9 Act-1 rectangle centered at (7,6); this helper maps those
 * "Act-1-local" offsets onto the new grid (shift +3 cols, +4 rows; even row shift keeps parity).
 */
export function spireHex(col: number, row: number): HexCoord {
  return offsetToAxial(col + 3, row + 4);
}
