import type {
  DraxisCanonStatus,
  DraxisEnvironmentId,
  DraxisModelEntry,
  DraxisRegistryFile,
} from './draxisTypes';

export class DraxisCatalog {
  private readonly byId = new Map<string, DraxisModelEntry>();
  public readonly entries: readonly DraxisModelEntry[];
  public readonly sourceRepo: string;
  public readonly sourceCommit: string;

  constructor(registry: DraxisRegistryFile) {
    this.entries = registry.entries;
    this.sourceRepo = registry.sourceRepo ?? 'westkitty/Starsilk-The-Living-All';
    this.sourceCommit = registry.sourceCommit ?? 'eff7a04aa94de49079baf92ceade01fbf8cfa2a0';
    for (const entry of registry.entries) {
      this.byId.set(entry.id, entry);
    }
  }

  public get(id: string): DraxisModelEntry | undefined {
    return this.byId.get(id);
  }

  public filter(opts: {
    query?: string;
    canonStatus?: DraxisCanonStatus | 'all';
    family?: string | 'all';
    environment?: DraxisEnvironmentId | 'all';
    packagedOnly?: boolean;
  }): DraxisModelEntry[] {
    const q = (opts.query ?? '').trim().toLowerCase();
    return this.entries.filter((e) => {
      if (opts.canonStatus && opts.canonStatus !== 'all' && e.canonStatus !== opts.canonStatus) return false;
      if (opts.family && opts.family !== 'all' && e.family !== opts.family) return false;
      if (opts.environment && opts.environment !== 'all' && !e.compatibleEnvironments.includes(opts.environment)) {
        return false;
      }
      if (opts.packagedOnly && e.runtimeStatus !== 'RUNTIME_PACKAGED') return false;
      if (q) {
        const hay = `${e.code} ${e.id} ${e.name} ${e.family} ${e.subtype}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }
}

export async function loadDraxisCatalog(url = './assets/draxis/registry.json'): Promise<DraxisCatalog> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load DRAXIS registry (${res.status} ${res.statusText}) from ${url}`);
  }
  const data = (await res.json()) as DraxisRegistryFile;
  if (!Array.isArray(data.entries)) {
    throw new Error(`Invalid DRAXIS registry payload at ${url}`);
  }
  return new DraxisCatalog(data);
}
