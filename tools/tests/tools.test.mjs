import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateSubnet } from '../cidr/calculate.mjs';
import { formatTimestamp, parseUnixTimestamp, parseWallTime } from '../timestamp/convert.mjs';
import { formatJson } from '../json-format/format.mjs';

test('IPv4 subnets report the block, mask and usable hosts for conventional and host prefixes', () => {
  assert.deepEqual(calculateSubnet('192.168.1.70/26'), {
    version: 4, prefix: 26, first: '192.168.1.64', last: '192.168.1.127', addressCount: 64n,
    mask: '255.255.255.192', broadcast: '192.168.1.127', usableCount: 62n,
    firstUsable: '192.168.1.65', lastUsable: '192.168.1.126',
  });
  const link = calculateSubnet('192.168.1.3/31');
  assert.equal(link.broadcast, null);
  assert.equal(link.firstUsable, '192.168.1.2');
  assert.equal(link.lastUsable, '192.168.1.3');
  assert.equal(link.usableCount, 2n);
  assert.equal(calculateSubnet('192.168.1.3/32').usableCount, 1n);
  assert.equal(calculateSubnet('8.8.8.8/0').addressCount, 2n ** 32n);
});

test('IPv6 subnet calculations preserve 128-bit boundaries and reject malformed CIDRs', () => {
  assert.deepEqual(calculateSubnet('2001:DB8:0001:0000:0000:0000:0000:0042/64'), {
    version: 6, prefix: 64, first: '2001:db8:1::', last: '2001:db8:1:0:ffff:ffff:ffff:ffff', addressCount: 2n ** 64n,
  });
  assert.equal(calculateSubnet('::/0').addressCount, 2n ** 128n);
  assert.equal(calculateSubnet('::ffff:192.168.1.1/128').first, '::ffff:c0a8:101');
  for (const input of ['8.8.8.8', '8.8.8.8/33', '256.0.0.1/8', '::1/129', '::1/64/1', 'fe80::1%12/64']) {
    assert.equal(calculateSubnet(input), null, input);
  }
});

test('Unix timestamps retain the sign and millisecond precision for both units', () => {
  assert.equal(parseUnixTimestamp('-0.123', 'seconds'), -123);
  assert.equal(parseUnixTimestamp('1767225600.007', 'seconds'), 1767225600007);
  assert.equal(parseUnixTimestamp('1767225600007', 'milliseconds'), 1767225600007);
  assert.deepEqual(formatTimestamp(-123), {
    seconds: '-0.123', milliseconds: '-123', utc: '1969-12-31 23:59:59.877', eastEight: '1970-01-01 07:59:59.877',
  });
  for (const input of ['1e3', '1.1234', '9999999999999999', ' ']) {
    assert.equal(parseUnixTimestamp(input, 'seconds'), null, input);
  }
  assert.equal(parseUnixTimestamp('1.0', 'milliseconds'), null);
});

test('date conversion applies the selected offset and validates the actual calendar date', () => {
  assert.equal(parseWallTime('1970-01-01 08:00', 'east-eight'), 0);
  assert.equal(parseWallTime('1970-01-01', 'utc'), 0);
  assert.equal(parseWallTime('2024-02-29T08:00:00.5', 'east-eight'), Date.UTC(2024, 1, 29, 0, 0, 0, 500));
  assert.equal(formatTimestamp(parseWallTime('0001-01-01', 'utc')).utc, '0001-01-01 00:00:00.000');
  for (const input of ['2023-02-29', '2026-02-30', '2026-04-31', '2026-01-01 24:00', '2026-01-01 09:30Z', '0000-01-01']) {
    assert.equal(parseWallTime(input, 'utc'), null, input);
  }
});

test('JSON formatting changes layout while keeping number literals, duplicate keys and escapes', () => {
  const input = String.raw` { "n" : 90071992547409931234, "n" : 1.20e+40, "10" : "\u4e2d", "2": [{} , [ ]], "s": "a b\"{}" } `;
  const compact = String.raw`{"n":90071992547409931234,"n":1.20e+40,"10":"\u4e2d","2":[{},[]],"s":"a b\"{}"}`;
  assert.equal(formatJson(input, 0), compact);
  const pretty = formatJson(input, 4);
  assert.ok(pretty.includes('\n    "n": 90071992547409931234,\n    "n": 1.20e+40,'));
  assert.equal(formatJson(pretty, 0), compact);
  assert.equal(formatJson(' [ [ ] , { } ] ', 2), '[\n  [],\n  {}\n]');
  assert.equal(formatJson(' null ', 2), 'null');
  assert.throws(() => formatJson('{"foo":1,}', 2), SyntaxError);
});
