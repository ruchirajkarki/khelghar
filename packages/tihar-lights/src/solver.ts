import type { Board } from "./board";

export interface SolveResult {
  /** Solutions found, stopped at the limit (so 2 means "more than one"). */
  count: number;
  /** The first solution found. */
  solution: number[] | null;
  /** How many times the solver had to guess. 0 means pure logic solves it. */
  guesses: number;
  /** True if the search gave up because it got too big. */
  gaveUp: boolean;
}

/**
 * Logic first, then careful guessing. Each link keeps a range [lo, hi] of
 * how many strings it can hold; house numbers, crossings and "everything
 * must join up" squeeze the ranges until they close.
 */
export function solve(board: Board, limit = 2, maxNodes = 50_000): SolveResult {
  const nLinks = board.links.length;
  const lo = new Int8Array(nLinks);
  const hi = new Int8Array(nLinks).fill(2);
  const result: SolveResult = { count: 0, solution: null, guesses: 0, gaveUp: false };
  let nodes = 0;

  const search = (lo: Int8Array, hi: Int8Array): void => {
    if (result.count >= limit || result.gaveUp) return;
    if (++nodes > maxNodes) {
      result.gaveUp = true;
      return;
    }
    if (!propagate(board, lo, hi)) return;
    let pick = -1;
    let pickScore = Infinity;
    for (let l = 0; l < nLinks; l++) {
      if (lo[l] === hi[l]) continue;
      const score = hi[l] - lo[l];
      if (score < pickScore) {
        pickScore = score;
        pick = l;
        if (score === 1) break;
      }
    }
    if (pick === -1) {
      result.count++;
      if (!result.solution) result.solution = Array.from(lo);
      return;
    }
    result.guesses++;
    for (let v = hi[pick]; v >= lo[pick]; v--) {
      const lo2 = lo.slice();
      const hi2 = hi.slice();
      lo2[pick] = v;
      hi2[pick] = v;
      search(lo2, hi2);
      if (result.count >= limit || result.gaveUp) return;
    }
  };

  search(lo, hi);
  return result;
}

function propagate(board: Board, lo: Int8Array, hi: Int8Array): boolean {
  const { houses } = board.puzzle;
  let changed = true;
  while (changed) {
    changed = false;
    for (let l = 0; l < lo.length; l++) {
      if (lo[l] === 0) continue;
      for (const c of board.crosses[l]) {
        if (hi[c] > 0) {
          if (lo[c] > 0) return false;
          hi[c] = 0;
          changed = true;
        }
      }
    }
    for (let h = 0; h < houses.length; h++) {
      const need = houses[h].need;
      const inc = board.linksOf[h];
      for (const l of inc) {
        let otherLo = 0;
        let otherHi = 0;
        for (const m of inc) {
          if (m === l) continue;
          otherLo += lo[m];
          otherHi += hi[m];
        }
        const nlo = Math.max(lo[l], need - otherHi);
        const nhi = Math.min(hi[l], need - otherLo);
        if (nlo > nhi) return false;
        if (nlo !== lo[l] || nhi !== hi[l]) {
          lo[l] = nlo;
          hi[l] = nhi;
          changed = true;
        }
      }
    }
    // Joining up: a link whose strings would close off a small group of
    // houses (every house in it full) can't be at that count.
    if (!changed) {
      const closed = closeOffRule(board, lo, hi);
      if (closed === null) return false;
      changed = closed;
    }
  }
  return canStillJoin(board, hi);
}

/** Could every house still be joined, using links that may hold strings? */
function canStillJoin(board: Board, hi: Int8Array): boolean {
  const n = board.puzzle.houses.length;
  const seen = new Uint8Array(n);
  seen[0] = 1;
  const stack = [0];
  let count = 1;
  while (stack.length) {
    const h = stack.pop()!;
    for (const l of board.linksOf[h]) {
      if (hi[l] === 0) continue;
      const link = board.links[l];
      const o = link.a === h ? link.b : link.a;
      if (!seen[o]) {
        seen[o] = 1;
        count++;
        stack.push(o);
      }
    }
  }
  return count === n;
}

/**
 * For each open link, test its top count: if laying that many would fill
 * both houses and leave a closed group smaller than the whole puzzle, cap
 * the link below it. Returns true if anything changed, null on a
 * contradiction.
 */
function closeOffRule(board: Board, lo: Int8Array, hi: Int8Array): boolean | null {
  const houses = board.puzzle.houses;
  const n = houses.length;
  let changed = false;
  for (let l = 0; l < lo.length; l++) {
    if (lo[l] === hi[l] || hi[l] === 0) continue;
    const link = board.links[l];
    const v = hi[l];
    // Only cheap case: the two houses would both be full by this link and
    // by links already fixed, making a closed pair or group.
    const fullWith = (h: number) => {
      let sum = 0;
      for (const m of board.linksOf[h]) sum += m === l ? v : lo[m];
      return sum === houses[h].need;
    };
    if (!fullWith(link.a) || !fullWith(link.b)) continue;
    // Group reachable through fixed (lo > 0) links plus this one.
    const seen = new Set<number>([link.a, link.b]);
    const stack = [link.a, link.b];
    let closed = true;
    while (stack.length && closed) {
      const h = stack.pop()!;
      for (const m of board.linksOf[h]) {
        const amount = m === l ? v : lo[m];
        if (amount === 0) continue;
        const mm = board.links[m];
        const o = mm.a === h ? mm.b : mm.a;
        if (seen.has(o)) continue;
        if (!fullWith(o)) {
          closed = false;
          break;
        }
        seen.add(o);
        stack.push(o);
      }
    }
    if (closed && seen.size < n) {
      hi[l] = v - 1;
      if (hi[l] < lo[l]) return null;
      changed = true;
    }
  }
  return changed;
}
