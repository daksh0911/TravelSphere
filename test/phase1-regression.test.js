/* global process */
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { VEHICLES, CATEGORIES } from '../src/data/vehicleCatalog.js';
import { DESTINATIONS } from '../src/data/destinations.js';
import { formatPageTitle, DEFAULT_TITLE } from '../src/hooks/usePageTitle.js';

process.env.AUTH_SECRET = process.env.AUTH_SECRET || 'test-secret-test-secret-test-secret-123';
const { app } = await import('../server/server.js');
const { closeDb } = await import('../server/db.js');

after(async () => {
  try {
    await closeDb?.();
  } catch { /* ignore */ }
});

const BANNED_TRANSIT_WORDS = /\b(flight|airline|transatlantic|jet|aircraft|boeing|airbus|train|shinkansen|rail|bullet train|coachline|intercity bus)\b/i;

describe('Phase 1 Regression Suite (Items 1, 3, 10)', () => {
  it('Vehicles catalog contains zero flights, trains, or coaches and Corolla search matches strictly Toyota Corolla', () => {
    const validCategories = new Set(CATEGORIES.slice(1));
    assert.equal(VEHICLES.length, 24);
    for (const v of VEHICLES) {
      assert.ok(validCategories.has(v.category), `Invalid category on ${v.name}: ${v.category}`);
      assert.ok(v.price > 0, `Invalid price on ${v.name}`);
      assert.ok(v.type && v.pickup && v.image, `Missing specs on ${v.name}`);
      assert.ok(!BANNED_TRANSIT_WORDS.test(v.name), `Transit leaked into vehicle name: ${v.name}`);
      assert.ok(!BANNED_TRANSIT_WORDS.test(v.type), `Transit leaked into vehicle type: ${v.type}`);
    }
    const corollaMatches = VEHICLES.filter(v =>
      `${v.name} ${v.pickup} ${v.category} ${v.type} ${v.safety}`.toLowerCase().includes('corolla')
    );
    assert.equal(corollaMatches.length, 1);
    assert.equal(corollaMatches[0].name, 'Toyota Corolla');
  });

  it('Backend /api/vehicles excludes scheduled flights, trains, and buses by default', async () => {
    const server = http.createServer(app);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
      const { port } = server.address();
      const res = await fetch(`http://127.0.0.1:${port}/api/vehicles`, {
        headers: { Connection: 'close' }
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.ok(Array.isArray(data.vehicles));
      for (const v of data.vehicles) {
        const type = String(v.type || '').toLowerCase();
        assert.ok(!['flight', 'train', 'bus', 'coach', 'rail', 'plane', 'aircraft'].includes(type), `Transit type leaked from /api/vehicles: ${type}`);
        assert.ok(!BANNED_TRANSIT_WORDS.test(String(v.model || '')), `Transit model leaked from /api/vehicles: ${v.model}`);
      }
    } finally {
      server.closeAllConnections?.();
      await new Promise(resolve => server.close(resolve));
    }
  });

  it('formatPageTitle appends | TravelSphere strictly once and prevents duplicates', () => {
    assert.equal(formatPageTitle(''), DEFAULT_TITLE);
    assert.equal(formatPageTitle(null), DEFAULT_TITLE);
    assert.equal(formatPageTitle('TravelSphere'), DEFAULT_TITLE);
    assert.equal(formatPageTitle('Hotels'), 'Hotels | TravelSphere');
    assert.equal(formatPageTitle('Tour Packages'), 'Tour Packages | TravelSphere');
    assert.equal(formatPageTitle('Privacy Policy'), 'Privacy Policy | TravelSphere');
    assert.equal(formatPageTitle('AI Trip Planner & Studio | TravelSphere'), 'AI Trip Planner & Studio | TravelSphere');
    assert.equal(formatPageTitle('Hotels | TravelSphere | TravelSphere'), 'Hotels | TravelSphere');
  });

  it('All 16 destinations have specific non-generic season, budget, weather, visa, activity, and safety guidance', () => {
    assert.equal(DESTINATIONS.length, 16);
    for (const d of DESTINATIONS) {
      assert.ok(d.season && !/check local conditions/i.test(d.season), `Generic season on ${d.id}`);
      assert.ok(d.budget && !/^varies$/i.test(d.budget.trim()), `Generic budget on ${d.id}`);
      assert.ok(d.weather && d.weather.length > 25, `Missing weather advisory on ${d.id}`);
      assert.ok(d.visaAdvisory && d.visaAdvisory.length > 25, `Missing visa advisory on ${d.id}`);
      assert.ok(d.activityNote && d.activityNote.length > 20, `Missing activity note on ${d.id}`);
      assert.ok(d.safetyNote && d.safetyNote.length > 20, `Missing safety note on ${d.id}`);
    }
  });
});
