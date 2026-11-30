import { parseIPv4, parseIPv6 } from '../../ip-lookup/address.mjs';

function formatAddress(value, version) {
  const groupCount = version === 4 ? 4 : 8;
  const groupBits = version === 4 ? 8n : 16n;
  const groupMask = (1n << groupBits) - 1n;
  const groups = Array.from({ length: groupCount }, (_, index) => (
    Number((value >> (BigInt(groupCount - index - 1) * groupBits)) & groupMask)
  ));
  if (version === 4) return groups.join('.');
  return parseIPv6(groups.map((group) => group.toString(16)).join(':')).canonical;
}

export function calculateSubnet(input) {
  const [address, prefixText, extra] = input.trim().split('/');
  if (extra !== undefined || !/^(?:0|[1-9]\d{0,2})$/.test(prefixText ?? '')) return null;

  const ipv4 = parseIPv4(address);
  const groups = ipv4 ?? parseIPv6(address)?.words;
  if (!groups) return null;

  const version = ipv4 ? 4 : 6;
  const groupBits = ipv4 ? 8n : 16n;
  const bits = groups.length * Number(groupBits);
  const prefix = Number(prefixText);
  if (prefix > bits) return null;

  const value = groups.reduce((result, group) => (result << groupBits) | BigInt(group), 0n);
  const hostBits = BigInt(bits - prefix);
  const addressCount = 1n << hostBits;
  const first = (value >> hostBits) << hostBits;
  const last = first + addressCount - 1n;
  const result = {
    version, prefix, addressCount,
    first: formatAddress(first, version),
    last: formatAddress(last, version),
  };

  if (ipv4) {
    const subnetMask = ((1n << 32n) - 1n) ^ (addressCount - 1n);
    const hasBroadcast = prefix < 31;
    result.mask = formatAddress(subnetMask, 4);
    result.broadcast = hasBroadcast ? result.last : null;
    result.usableCount = addressCount - (hasBroadcast ? 2n : 0n);
    result.firstUsable = hasBroadcast ? formatAddress(first + 1n, 4) : result.first;
    result.lastUsable = hasBroadcast ? formatAddress(last - 1n, 4) : result.last;
  }

  return result;
}
