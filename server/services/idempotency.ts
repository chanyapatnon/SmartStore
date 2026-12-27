// Bounded in-memory webhook idempotency store.
// Replace with Redis or a PostgreSQL unique constraint in multi-instance production.
const MAX_IDEMPOTENCY_KEYS = 10_000;

export class IdempotencyStore {
  private readonly keys = new Set<string>();
  private readonly maxKeys: number;

  constructor(maxKeys: number = MAX_IDEMPOTENCY_KEYS) {
    this.maxKeys = maxKeys;
  }

  has(key: string): boolean {
    return this.keys.has(key);
  }

  remember(key: string): void {
    if (this.keys.size >= this.maxKeys) {
      const oldest = this.keys.values().next().value;
      if (oldest) this.keys.delete(oldest);
    }
    this.keys.add(key);
  }

  checkAndRemember(key: string): boolean {
    if (this.keys.has(key)) return false;
    this.remember(key);
    return true;
  }
}

export const webhookIdempotencyStore = new IdempotencyStore();
