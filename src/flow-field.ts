/**
 * A flow field over the Venue's grid: for every cell an Attendee can stand in, how far
 * it is to the front of the Floor (the Floor cells next to the Stage), and which
 * neighbouring cell to step into to get there fastest. Internal to the Gig.
 */

import type { Cell } from "./gig";

export interface FlowField {
  /** Whether the front of the Floor can be reached from this cell. */
  reachesFront(cell: Cell): boolean;
  /** How far it is from this cell to the front of the Floor: 0 at the front, Infinity if unreachable. */
  distanceToFront(cell: Cell): number;
  /**
   * The neighbouring cell to step into next on the shortest way to the front, or
   * undefined if this cell is already at the front or cannot reach it.
   */
  nextCell(cell: Cell): Cell | undefined;
}

export interface Grid {
  readonly columns: number;
  readonly rows: number;
  /** Whether an Attendee can stand in this cell. Only called for cells inside the grid. */
  isWalkable(cell: Cell): boolean;
  /** Whether this walkable cell is at the front of the Floor, next to the Stage. */
  isFront(cell: Cell): boolean;
}

/** One way out of a cell: the neighbouring cell and the cost of stepping into it. */
interface Step {
  readonly cell: Cell;
  readonly cost: number;
}

const STRAIGHT = 1;
const DIAGONAL = Math.SQRT2;

/** Neighbour offsets in a fixed order, so ties are always broken the same way. */
const NEIGHBOURS = [
  { column: 0, row: -1, cost: STRAIGHT },
  { column: 0, row: 1, cost: STRAIGHT },
  { column: -1, row: 0, cost: STRAIGHT },
  { column: 1, row: 0, cost: STRAIGHT },
  { column: -1, row: -1, cost: DIAGONAL },
  { column: 1, row: -1, cost: DIAGONAL },
  { column: -1, row: 1, cost: DIAGONAL },
  { column: 1, row: 1, cost: DIAGONAL },
] as const;

export function computeFlowField(grid: Grid): FlowField {
  const { columns, rows } = grid;
  const index = (cell: Cell) => cell.row * columns + cell.column;
  const inGrid = (cell: Cell) =>
    cell.column >= 0 && cell.column < columns && cell.row >= 0 && cell.row < rows;
  const walkable = (cell: Cell) => inGrid(cell) && grid.isWalkable(cell);

  /**
   * The walkable neighbours of a cell and the cost of stepping to each. A diagonal step
   * is allowed only when both cells it passes beside are walkable, so Attendees never
   * cut the corner of a Barrier.
   */
  function stepsFrom(cell: Cell): Step[] {
    const steps: Step[] = [];
    for (const offset of NEIGHBOURS) {
      const next = { column: cell.column + offset.column, row: cell.row + offset.row };
      if (!walkable(next)) continue;
      if (
        offset.cost === DIAGONAL &&
        !(walkable({ column: next.column, row: cell.row }) && walkable({ column: cell.column, row: next.row }))
      ) {
        continue;
      }
      steps.push({ cell: next, cost: offset.cost });
    }
    return steps;
  }

  // Dijkstra outwards from every front cell. The queue breaks ties between equally near
  // cells by the order they were queued in, so the result is fully deterministic.
  const distance = new Array<number>(columns * rows).fill(Infinity);
  const settled = new Array<boolean>(columns * rows).fill(false);
  const queue = createQueue();
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const cell = { column, row };
      if (walkable(cell) && grid.isFront(cell)) {
        distance[index(cell)] = 0;
        queue.push(cell, 0);
      }
    }
  }
  for (let cell = queue.pop(); cell; cell = queue.pop()) {
    if (settled[index(cell)]) continue;
    settled[index(cell)] = true;
    for (const step of stepsFrom(cell)) {
      const through = distance[index(cell)]! + step.cost;
      if (through < distance[index(step.cell)]!) {
        distance[index(step.cell)] = through;
        queue.push(step.cell, through);
      }
    }
  }

  const distanceAt = (cell: Cell) => (inGrid(cell) ? distance[index(cell)]! : Infinity);

  return {
    reachesFront: (cell) => distanceAt(cell) < Infinity,
    distanceToFront: distanceAt,

    nextCell(cell) {
      const here = distanceAt(cell);
      if (here === 0 || here === Infinity) return undefined;
      let best: Cell | undefined;
      let bestCost = Infinity;
      for (const step of stepsFrom(cell)) {
        const cost = step.cost + distanceAt(step.cell);
        if (cost < bestCost) {
          best = step.cell;
          bestCost = cost;
        }
      }
      return best;
    },
  };
}

/** A queue entry: a cell, how far it is, and when it was queued. */
interface Queued {
  readonly cell: Cell;
  readonly distance: number;
  readonly order: number;
}

/**
 * A priority queue of cells (a binary heap): `pop` gives the nearest cell, and the
 * earliest queued of equally near cells.
 */
function createQueue(): { push(cell: Cell, distance: number): void; pop(): Cell | undefined } {
  const heap: Queued[] = [];
  let queued = 0;
  const before = (a: Queued, b: Queued) => a.distance < b.distance || (a.distance === b.distance && a.order < b.order);
  const swap = (i: number, j: number) => {
    [heap[i], heap[j]] = [heap[j]!, heap[i]!];
  };
  return {
    push(cell, distance) {
      heap.push({ cell, distance, order: queued++ });
      for (let i = heap.length - 1; i > 0; ) {
        const parent = (i - 1) >> 1;
        if (!before(heap[i]!, heap[parent]!)) break;
        swap(i, parent);
        i = parent;
      }
    },
    pop() {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length > 0 && last) {
        heap[0] = last;
        for (let i = 0; ; ) {
          const left = 2 * i + 1;
          const right = left + 1;
          let first = i;
          if (left < heap.length && before(heap[left]!, heap[first]!)) first = left;
          if (right < heap.length && before(heap[right]!, heap[first]!)) first = right;
          if (first === i) break;
          swap(i, first);
          i = first;
        }
      }
      return top?.cell;
    },
  };
}
