const dateLimit = 8_640_000_000_000_000n;
const eastEightMs = 8 * 60 * 60 * 1000;

export function parseUnixTimestamp(input, unit) {
  const match = /^([+-]?)(\d{1,16})(?:\.(\d{1,3}))?$/.exec(input.trim());
  if (!match || (unit !== 'seconds' && unit !== 'milliseconds')) return null;
  const [, sign, whole, fraction] = match;
  if (unit === 'milliseconds' && fraction !== undefined) return null;
  let ms = BigInt(whole);
  if (unit === 'seconds') ms = ms * 1000n + BigInt((fraction ?? '').padEnd(3, '0'));
  if (sign === '-') ms = -ms;
  if (ms < -dateLimit || ms + BigInt(eastEightMs) > dateLimit) return null;
  return Number(ms);
}

export function parseWallTime(input, zone) {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/.exec(input.trim());
  if (!match || (zone !== 'utc' && zone !== 'east-eight')) return null;
  const [, year, month, day, hour = '00', minute = '00', second = '00', fraction = ''] = match;
  if (year === '0000') return null;
  const canonical = `${year}-${month}-${day}T${hour}:${minute}:${second}.${fraction.padEnd(3, '0')}Z`;
  const date = new Date(canonical);
  if (!Number.isFinite(date.valueOf()) || date.toISOString() !== canonical) return null;
  return date.valueOf() - (zone === 'east-eight' ? eastEightMs : 0);
}

export function formatTimestamp(ms) {
  const whole = Math.floor(Math.abs(ms) / 1000);
  const fraction = String(Math.abs(ms) % 1000).padStart(3, '0').replace(/0+$/, '');
  const seconds = `${ms < 0 ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`;
  return {
    seconds,
    milliseconds: String(ms),
    utc: new Date(ms).toISOString().replace('T', ' ').replace('Z', ''),
    eastEight: new Date(ms + eastEightMs).toISOString().replace('T', ' ').replace('Z', ''),
  };
}
