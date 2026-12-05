import assert from 'node:assert/strict';
import test from 'node:test';
import {parseRoofPackPricePence} from '../src/roof-pack-price.ts';

test('pack prices preserve exact pence, including the safe integer boundary', () => {
 assert.equal(parseRoofPackPricePence(' 12.35 '),1235);
 assert.equal(parseRoofPackPricePence('0.1'),10);
 assert.equal(parseRoofPackPricePence('0'),0);
 assert.equal(parseRoofPackPricePence('90071992547409.91'),Number.MAX_SAFE_INTEGER);
 for(const invalid of ['90071992547409.92','-1','1.234','1e2','Infinity','']) {
  assert.equal(parseRoofPackPricePence(invalid),null);
 }
});
