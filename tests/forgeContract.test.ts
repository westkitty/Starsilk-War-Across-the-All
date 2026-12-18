import { describe, expect, it } from 'vitest';
import { advanceGate, fromZUp, gallery, gateClear, initialGate, moveVisitor, shipLengths, shots, toggleGate } from '../src/forge/contract';

describe('Forge observation fixture contracts', () => {
  it('keeps the seven approved intake IDs unique and explicit', () => {
    expect(gallery.map(x=>x.code)).toEqual(['10-04','50-21','50-22','50-23','50-24','50-25','50-26']);
    expect(new Set(gallery.map(x=>x.id)).size).toBe(7);
    expect(shipLengths).toEqual([11,24,65,142,280]);
  });

  it('blocks a direct crossing while closed or opening and allows the real move after clearance', () => {
    const closed=moveVisitor(initialGate(),-8);
    expect(closed.z).toBe(.46);expect(closed.crossings).toBe(0);
    const opening=advanceGate(toggleGate(closed),.4);
    expect(gateClear(opening)).toBe(false);
    expect(moveVisitor(opening,-1).z).toBe(.46);
    const open=advanceGate(opening,.4);
    expect(gateClear(open)).toBe(true);
    const crossed=moveVisitor(open,-2);
    expect(crossed.z).toBe(-1.54);expect(crossed.crossings).toBe(1);
  });

  it('refuses a close command with a visitor in the opening', () => {
    const open={...initialGate(),target:1 as const,openness:1,z:.2};
    expect(toggleGate(open)).toBe(open);
    expect(toggleGate({...open,z:.9}).target).toBe(0);
    expect(moveVisitor(open,Infinity)).toBe(open);
  });

  it('transforms the source six-shot board into native Y-up without changing length', () => {
    expect(fromZUp([7,-9,5.4])).toEqual([7,5.4,9]);
    expect(shots).toHaveLength(6);
    expect(shots.map(s=>s.fov)).toEqual([42,48,42,38,46,42]);
    for(const s of shots)expect(Math.hypot(...fromZUp(s.eye))).toBeCloseTo(Math.hypot(...s.eye),12);
  });
});
