const privateIPv4 = { type: '私有 IPv4 地址', usage: '常用于家庭、学校或公司内部网络。' };
const loopback = { type: '本机回环地址', usage: '用于从当前设备访问自身。' };
const linkLocal = { type: '链路本地地址', usage: '只用于同一网络链路上的设备通信。' };
const documentation = { type: '文档示例地址', usage: '保留给文档和示例使用。' };
const multicast = { type: '组播地址', usage: '用于向一组接收者发送数据。' };
const unspecified = { type: '未指定地址', usage: '表示尚未指定具体的网络地址。' };

export function parseIPv4(address) {
  if (!/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(address)) return null;
  const octets = address.split('.').map(Number);
  return octets.every((octet) => octet <= 255) ? octets : null;
}

const ipv4Ranges = [
  ['0.0.0.0/32', unspecified],
  ['0.0.0.0/8', { type: '本网络地址', usage: '用于本网络标识。' }],
  ['10.0.0.0/8', privateIPv4],
  ['100.64.0.0/10', { type: '运营商共享地址', usage: '常用于运营商级 NAT（CGNAT）。' }],
  ['127.0.0.0/8', loopback],
  ['169.254.0.0/16', linkLocal],
  ['172.16.0.0/12', privateIPv4],
  ['192.0.2.0/24', documentation],
  ['192.168.0.0/16', privateIPv4],
  ['198.18.0.0/15', { type: '网络基准测试地址', usage: '保留给网络设备的性能测试使用。' }],
  ['198.51.100.0/24', documentation],
  ['203.0.113.0/24', documentation],
  ['224.0.0.0/4', multicast],
  ['255.255.255.255/32', { type: '本地广播地址', usage: '用于向当前链路广播。' }],
  ['240.0.0.0/4', { type: '保留地址', usage: '保留给特殊用途。' }],
].map(([range, description]) => {
  const [base, prefix] = range.split('/');
  const shift = 32 - Number(prefix);
  return { range, description, shift, network: ipv4Number(parseIPv4(base)) >>> shift };
});

function ipv4Number(octets) {
  return octets.reduce((value, octet) => value * 256 + octet, 0);
}

function classifyIPv4(octets) {
  const value = ipv4Number(octets);
  const match = ipv4Ranges.find(({ shift, network }) => (value >>> shift) === network);
  return match ? { ...match.description, range: match.range } : null;
}

export function parseIPv6(address) {
  if (!address.includes(':') || !/^[\da-f:.]+$/i.test(address)) return null;
  // The URL parser validates IPv6 and normalizes compression and embedded IPv4.
  let canonical;
  try {
    canonical = new URL(`http://[${address}]/`).hostname.slice(1, -1);
  } catch {
    return null;
  }
  const [head, tail] = canonical.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const zeros = Array(8 - left.length - right.length).fill('0');
  const words = [...left, ...zeros, ...right].map((word) => Number.parseInt(word, 16));
  return { canonical, words };
}

function classifyIPv6(address, words) {
  const [first, second] = words;
  if (address === '::') return { ...unspecified, range: '::/128' };
  if (address === '::1') return { ...loopback, range: '::1/128' };
  if (words.slice(0, 6).every((word) => word === 0)) {
    return { type: '旧式 IPv4 兼容地址', range: '::/96', usage: '曾用于 IPv4 到 IPv6 的过渡，现已弃用。' };
  }
  if ((first & 0xfe00) === 0xfc00) {
    return { type: '唯一本地 IPv6 地址', range: 'fc00::/7', usage: '用于内部 IPv6 网络。' };
  }
  if ((first & 0xffc0) === 0xfe80) return { ...linkLocal, range: 'fe80::/10' };
  if ((first & 0xff00) === 0xff00) return { ...multicast, range: 'ff00::/8' };
  if (first === 0x2001 && second === 0x0db8) return { ...documentation, range: '2001:db8::/32' };
  if (first === 0x3fff && (second & 0xf000) === 0) return { ...documentation, range: '3fff::/20' };
  return null;
}

export function inspectAddress(input) {
  const address = input.trim();
  const octets = parseIPv4(address);
  if (octets) return { address, version: 4, special: classifyIPv4(octets), lookupAddress: address };

  const [literal, zone, extra] = address.split('%');
  if (extra !== undefined || (zone !== undefined && !/^[\w.~-]+$/.test(zone))) return null;
  const ipv6 = parseIPv6(literal);
  if (!ipv6) return null;
  const { canonical, words } = ipv6;

  const special = classifyIPv6(canonical, words);
  if (zone !== undefined && special?.range !== 'fe80::/10') return null;
  if (words.slice(0, 5).every((word) => word === 0) && words[5] === 0xffff) {
    const mapped = [words[6] >> 8, words[6] & 255, words[7] >> 8, words[7] & 255];
    const mappedAddress = mapped.join('.');
    return { address, version: 6, special: classifyIPv4(mapped), lookupAddress: mappedAddress, mappedAddress };
  }
  return { address, version: 6, special, lookupAddress: canonical };
}
