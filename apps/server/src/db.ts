import { actionTypeSchema, type ActionType, type Pet } from '@grooming/shared';
import type { EndingStore } from './ending.js';

/** 저장된 Pet JSON을 읽는다. 나중에 추가된 필드가 없으면 기본값을 채운다 */
export function parseStoredPet(json: string): Pet {
  const stored = JSON.parse(json) as Omit<Pet, 'seniorPromptPending'> & Partial<Pet>;
  return { ...stored, seniorPromptPending: stored.seniorPromptPending ?? false };
}

/** action_log 집계 행을 행동별 횟수로 바꾼다. 알 수 없는 행동 이름은 버린다 */
export function toActionCounts(
  rows: Iterable<{ action: string; n: number }>,
): Partial<Record<ActionType, number>> {
  const counts: Partial<Record<ActionType, number>> = {};
  for (const row of rows) {
    const parsed = actionTypeSchema.safeParse(row.action);
    if (parsed.success) counts[parsed.data] = row.n;
  }
  return counts;
}

/** PetRoom SQLite(pet, action_log 테이블) 위의 펫 저장소. 테이블은 PetRoom이 먼저 만든다 */
export class SqlPetStore implements EndingStore {
  constructor(private readonly sql: SqlStorage) {}

  hasPetTable(): boolean {
    return (
      this.sql
        .exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'pet'")
        .toArray().length > 0
    );
  }

  loadTokenHash(): string | null {
    const row = this.sql
      .exec<{ token_hash: string }>('SELECT token_hash FROM pet LIMIT 1')
      .toArray()[0];
    return row?.token_hash ?? null;
  }

  loadPet(): Pet | null {
    const row = this.sql.exec<{ data: string }>('SELECT data FROM pet LIMIT 1').toArray()[0];
    return row ? parseStoredPet(row.data) : null;
  }

  savePet(pet: Pet): void {
    this.sql.exec('UPDATE pet SET data = ? WHERE id = ?', JSON.stringify(pet), pet.id);
  }

  countSuccessfulActions(): Partial<Record<ActionType, number>> {
    return toActionCounts(
      this.sql
        .exec<{ action: string; n: number }>(
          'SELECT action, COUNT(*) AS n FROM action_log WHERE refused = 0 GROUP BY action',
        )
        .toArray(),
    );
  }
}
