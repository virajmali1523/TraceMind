import { createHash } from 'node:crypto';

/**
 * Deterministic 32-bit Mulberry32 PRNG + synthetic Indian enterprise data pools.
 */
export class SeededRandom {
  private state: number;

  constructor(seedInput: string | number) {
    if (typeof seedInput === 'number' && Number.isFinite(seedInput)) {
      this.state = seedInput >>> 0;
    } else {
      const digest = createHash('sha256').update(String(seedInput)).digest();
      this.state = digest.readUInt32BE(0) >>> 0;
    }
    if (this.state === 0) this.state = 0x6d2b79f5;
  }

  /** Returns float in [0, 1). */
  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  int(minInclusive: number, maxInclusive: number): number {
    return Math.floor(this.next() * (maxInclusive - minInclusive + 1)) + minInclusive;
  }

  float(minInclusive: number, maxExclusive: number): number {
    return minInclusive + this.next() * (maxExclusive - minInclusive);
  }

  bool(probability = 0.5): boolean {
    return this.next() < probability;
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new Error('SeededRandom.pick called on empty array');
    }
    return items[this.int(0, items.length - 1)]!;
  }

  weighted<T>(entries: ReadonlyArray<{ value: T; weight: number }>): T {
    const total = entries.reduce((acc, e) => acc + Math.max(0, e.weight), 0);
    if (total <= 0) return entries[0]!.value;
    let roll = this.next() * total;
    for (const entry of entries) {
      roll -= Math.max(0, entry.weight);
      if (roll <= 0) return entry.value;
    }
    return entries[entries.length - 1]!.value;
  }

  shuffle<T>(items: readonly T[]): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = this.int(0, i);
      [copy[i], copy[j]] = [copy[j]!, copy[i]!];
    }
    return copy;
  }

  /**
   * Produces a valid coordinate offset in degrees from (baseLat, baseLng) at [minMeters, maxMeters].
   */
  offsetCoordinates(
    baseLat: number,
    baseLng: number,
    minMeters: number,
    maxMeters: number,
  ): { lat: number; lng: number } {
    const distanceM = this.float(minMeters, maxMeters);
    const angle = this.float(0, 2 * Math.PI);
    const dLat = (distanceM * Math.cos(angle)) / 111_320;
    const dLng =
      (distanceM * Math.sin(angle)) /
      (111_320 * Math.max(0.2, Math.cos((baseLat * Math.PI) / 180)));
    return {
      lat: Math.round((baseLat + dLat) * 1_000_000) / 1_000_000,
      lng: Math.round((baseLng + dLng) * 1_000_000) / 1_000_000,
    };
  }
}

/**
 * Generates a deterministic UUID v4-formatted identifier from namespace + key.
 * Enables idempotent reruns and manifest-scoped cleanup without name hacks.
 */
export function deterministicUuid(namespace: string, key: string): string {
  const buf = createHash('sha256').update(`${namespace}::${key}`).digest();
  const bytes = Buffer.from(buf.subarray(0, 16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export const SYNTHETIC_FIRST_NAMES = [
  'Aarav', 'Vivaan', 'Aditya', 'Vihaan', 'Arjun', 'Sai', 'Reyansh', 'Ayaan', 'Krishna', 'Ishaan',
  'Shaurya', 'Atharv', 'Kabir', 'Rohan', 'Pranav', 'Siddharth', 'Kunal', 'Manish', 'Nikhil', 'Saurabh',
  'Gaurav', 'Tushar', 'Harshad', 'Sanket', 'Mayur', 'Omkar', 'Tejas', 'Tanmay', 'Shubham', 'Varun',
  'Ananya', 'Diya', 'Isha', 'Kavya', 'Meera', 'Nandini', 'Priya', 'Riya', 'Sanya', 'Tanvi',
  'Aditi', 'Bhavna', 'Chaitrali', 'Devika', 'Gauri', 'Janvi', 'Kirti', 'Madhura', 'Neha', 'Pallavi',
  'Pooja', 'Pranjal', 'Radhika', 'Rashmi', 'Shruti', 'Snehal', 'Swati', 'Vaishnavi', 'Vidya', 'Zoya',
] as const;

export const SYNTHETIC_LAST_NAMES = [
  'Sharma', 'Verma', 'Kulkarni', 'Deshmukh', 'Joshi', 'Patil', 'Bhat', 'Nair', 'Iyer', 'Rao',
  'Mehta', 'Shah', 'Bansal', 'Gupta', 'Agarwal', 'Chaudhari', 'Sawant', 'Gokhale', 'Pawar', 'Jadhav',
  'More', 'Shinde', 'Bhonsale', 'Chavan', 'Kamble', 'Gaikwad', 'Kshirsagar', 'Panse', 'Apte', 'Kulkarni',
  'Tiwari', 'Mishra', 'Dubey', 'Pandey', 'Tripathi', 'Kapoor', 'Malhotra', 'Khanna', 'Sethi', 'Gill',
  'Menon', 'Pillai', 'Krishnan', 'Subramanian', 'Reddy', 'Naidu', 'Chatterjee', 'Banerjee', 'Mukherjee', 'Sen',
] as const;

