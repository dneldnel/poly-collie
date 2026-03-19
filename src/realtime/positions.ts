import { DATA_API, POSITIONS_MAX_OFFSET, POSITIONS_PAGE_SIZE } from "../constant";

export interface OpenPosition {
  asset: string;
  conditionId: string;
  size: number;
  curPrice: number;
  slug?: string;
  outcome?: string;
  endDate?: string;
}

export interface PositionSnapshotValue {
  size: number;
  curPrice: number;
  slug?: string;
  outcome?: string;
  conditionId: string;
  endDate?: string;
}

export interface PositionSnapshot {
  [asset: string]: PositionSnapshotValue;
}

function isExpired(endDate?: string): boolean {
  if (!endDate) return false;
  const timestamp = new Date(endDate).getTime();
  return !Number.isNaN(timestamp) && timestamp < Date.now();
}

export async function fetchOpenPositions(user: string): Promise<OpenPosition[]> {
  const all: OpenPosition[] = [];
  let offset = 0;

  while (offset <= POSITIONS_MAX_OFFSET) {
    const url = `${DATA_API}/positions?user=${encodeURIComponent(user)}&limit=${POSITIONS_PAGE_SIZE}&offset=${offset}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`positions ${response.status}`);
    const page = (await response.json()) as OpenPosition[];

    const valid = page.filter(
      (position) =>
        position.asset &&
        position.size > 0 &&
        (position.curPrice ?? 0) > 0 &&
        (position.curPrice ?? 1) !== 1 &&
        !isExpired(position.endDate)
    );

    all.push(...valid);
    if (page.length < POSITIONS_PAGE_SIZE) break;
    offset += POSITIONS_PAGE_SIZE;
  }

  return all;
}

export function toPositionSnapshot(positions: OpenPosition[]): PositionSnapshot {
  const snapshot: PositionSnapshot = {};
  for (const position of positions) {
    snapshot[position.asset] = {
      size: position.size,
      curPrice: position.curPrice,
      slug: position.slug,
      outcome: position.outcome,
      conditionId: position.conditionId,
      endDate: position.endDate,
    };
  }
  return snapshot;
}

export function toUiPositions(positions: OpenPosition[]): Array<{
  slug?: string;
  outcome?: string;
  size: number;
  curPrice: number;
}> {
  return positions.map((position) => ({
    slug: position.slug,
    outcome: position.outcome,
    size: position.size,
    curPrice: position.curPrice,
  }));
}
