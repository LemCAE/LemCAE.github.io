import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectAddress } from '../address.mjs';

test('accepts literal IPv4 and IPv6 addresses and rejects invalid input', () => {
  assert.equal(inspectAddress(' 8.8.8.8 ').lookupAddress, '8.8.8.8');
  assert.equal(inspectAddress('2001:4860:4860:0:0:0:0:8888').lookupAddress, '2001:4860:4860::8888');
  assert.equal(inspectAddress('2001:4860:1:2:3:4:5:A').lookupAddress, '2001:4860:1:2:3:4:5:a');
  for (const address of [
    '', '1.2.3', '256.2.3.4', '01.2.3.4', '127.1', '0x7f.0.0.1',
    'example.com', 'http://1.2.3.4', '1.2.3.4:443', '1.2.3.4/24', '1.2.3.4\n.5',
    '[::1]:443', '2001:::1', '::1::2', '12345::1', '::ffff:192.168.01.1',
    'fe80::1%', 'fe80::1%2%3', '2001:4860::1%12',
  ]) {
    assert.equal(inspectAddress(address), null, address);
  }
});

test('identifies private, local and special IPv4 addresses at their range boundaries', () => {
  for (const [address, range] of [
    ['10.255.255.255', '10.0.0.0/8'],
    ['172.16.0.0', '172.16.0.0/12'],
    ['172.31.255.255', '172.16.0.0/12'],
    ['192.168.255.255', '192.168.0.0/16'],
    ['100.64.0.0', '100.64.0.0/10'],
    ['100.127.255.255', '100.64.0.0/10'],
    ['127.2.3.4', '127.0.0.0/8'],
    ['169.254.8.1', '169.254.0.0/16'],
    ['192.0.2.8', '192.0.2.0/24'],
    ['0.0.0.0', '0.0.0.0/32'],
    ['255.255.255.255', '255.255.255.255/32'],
  ]) {
    assert.equal(inspectAddress(address).special?.range, range, address);
  }
  for (const address of ['11.0.0.0', '172.15.255.255', '172.32.0.0', '192.169.0.0', '100.63.255.255', '100.128.0.0']) {
    assert.equal(inspectAddress(address).special, null, address);
  }
});

test('identifies local IPv6 ranges, scoped link-local addresses and IPv4 mappings', () => {
  for (const [address, range] of [
    ['FC00::', 'fc00::/7'],
    ['fdff::1', 'fc00::/7'],
    ['fe80::1%12', 'fe80::/10'],
    ['febf::1%eth0', 'fe80::/10'],
    ['0:0:0:0:0:0:0:1', '::1/128'],
    ['::', '::/128'],
    ['ff02::1', 'ff00::/8'],
    ['2001:DB8::1', '2001:db8::/32'],
    ['3fff:fff::1', '3fff::/20'],
    ['::192.168.1.1', '::/96'],
    ['::FFFF:192.168.1.1', '192.168.0.0/16'],
    ['0:0:0:0:0:ffff:7f00:1', '127.0.0.0/8'],
  ]) {
    assert.equal(inspectAddress(address).special?.range, range, address);
  }
  const mapped = inspectAddress('::ffff:808:808');
  assert.equal(mapped.version, 6);
  assert.equal(mapped.mappedAddress, '8.8.8.8');
  assert.equal(mapped.lookupAddress, '8.8.8.8');
  assert.equal(mapped.special, null);
});
