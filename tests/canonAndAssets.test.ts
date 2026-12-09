import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { DraxisCatalog } from '../src/assets/draxisCatalog';
import type { DraxisRegistryFile } from '../src/assets/draxisTypes';

const ROOT = path.resolve(import.meta.dirname, '..');

describe('Canon & Asset Registry Integrity', () => {
  it('preserves all 65 DRAXIS entries and authentic Vortenbray SHA-256 hash', () => {
    const regRaw = fs.readFileSync(path.join(ROOT, 'public/assets/draxis/registry.json'), 'utf8');
    const reg = JSON.parse(regRaw) as DraxisRegistryFile;
    const catalog = new DraxisCatalog(reg);
    expect(catalog.entries.length).toBe(65);

    const vortenbray = catalog.get('012_vortenbray');
    expect(vortenbray).toBeDefined();
    expect(vortenbray?.runtimeStatus).toBe('RUNTIME_PACKAGED');
    expect(vortenbray?.canonStatus).toBe('canon-core-35');

    const glbBuf = fs.readFileSync(path.join(ROOT, 'public/assets/models/drakken/012_vortenbray.glb'));
    const actualSha = crypto.createHash('sha256').update(glbBuf).digest('hex');
    expect(actualSha).toBe('8caa2f3e45b39f127724b859306e746c1ef44706925fea5193c96f85116c4829');

    // Remaining 64 entries remain explicitly flagged CATALOGUED_NOT_PACKAGED
    const notPackaged = catalog.entries.filter((e) => e.runtimeStatus === 'CATALOGUED_NOT_PACKAGED');
    expect(notPackaged.length).toBe(64);
  });

  it('CANON.md enforces 170-year war, undated Sector Te, and starless Siege Wall', () => {
    const canon = fs.readFileSync(path.join(ROOT, 'CANON.md'), 'utf8');
    expect(canon).toContain('170 years');
    expect(canon).toContain('Undated incident');
    expect(canon).toContain('starless absence');
  });
});
