import { inspectAddress } from './address.mjs';

const form = document.getElementById('lookup-form');
const input = document.getElementById('ip-address');
const status = document.getElementById('lookup-status');
const result = document.getElementById('lookup-result');
const details = document.getElementById('lookup-details');
const countryNames = new Intl.DisplayNames(['zh-CN'], { type: 'region', fallback: 'none' });
let activeRequest;

function showResult(message, rows = [], tone = '') {
  status.textContent = message;
  status.dataset.tone = tone;
  details.replaceChildren(...rows.map(([label, value, monospace]) => {
    const row = document.createElement('div');
    const term = document.createElement('dt');
    const description = document.createElement('dd');
    term.textContent = label;
    if (monospace) {
      const code = document.createElement('code');
      code.textContent = value;
      description.append(code);
    } else {
      description.textContent = value;
    }
    row.append(term, description);
    return row;
  }));
  details.hidden = rows.length === 0;
}

function textField(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return /^(?:-|n\/a|unknown|null)$/i.test(trimmed) ? '' : trimmed;
}

function readLocation(data) {
  const code = textField(data.countryCode).toUpperCase();
  const country = (/^[A-Z]{2}$/.test(code) && code !== 'ZZ' ? countryNames.of(code) : '') || textField(data.countryName);
  const region = textField(data.regionName);
  const city = textField(data.cityName);
  const organization = textField(data.asnOrganization);
  return { country, region, city, organization };
}

async function lookup() {
  activeRequest?.abort();
  activeRequest = undefined;
  const info = inspectAddress(input.value);
  if (!info) {
    input.setAttribute('aria-invalid', 'true');
    showResult(input.value.trim() ? '请输入有效的 IPv4 或 IPv6 地址。' : '请输入要查询的 IP 地址。', [], 'error');
    input.focus();
    return;
  }
  input.removeAttribute('aria-invalid');

  const addressRows = [['IP 地址', info.address, true], ['地址版本', `IPv${info.version}`]];
  if (info.mappedAddress) addressRows.push(['映射的 IPv4', info.mappedAddress, true]);
  if (info.special) {
    const { type, range, usage } = info.special;
    showResult('已在浏览器中识别。此地址无公网归属地。', [
      ...addressRows, ['地址类型', type], ['所属网段', range, true], ['用途', usage],
    ]);
    return;
  }

  const controller = new AbortController();
  activeRequest = controller;
  const timeout = setTimeout(() => controller.abort(), 8000);
  showResult(`正在查询 ${info.address}…`);

  try {
    const endpoint = `https://free.freeipapi.com/api/v1/json/${info.lookupAddress}`;
    const response = await fetch(endpoint, { signal: controller.signal, referrerPolicy: 'no-referrer' });
    if (activeRequest !== controller) return;
    if (response.status === 429) {
      showResult('查询次数过多，请稍后再试。', addressRows, 'error');
      return;
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (activeRequest !== controller) return;
    const returned = inspectAddress(textField(data?.ipAddress));
    if (returned?.lookupAddress !== info.lookupAddress) throw new Error('Unexpected address in response');

    const { country, region, city, organization } = readLocation(data);
    const locationRows = [['国家或地区', country], ['省州 / 地区', region], ['城市', city]].filter(([, value]) => value);
    const rows = [...addressRows, ...locationRows];
    if (organization) rows.push(['网络机构', organization]);
    showResult(locationRows.length ? '已查询到公网 IP 的大致归属地。' : '数据源暂无此 IP 的归属地信息。', rows);
  } catch {
    if (activeRequest !== controller) return;
    showResult(controller.signal.aborted ? '查询超时，请重试。' : '暂时无法查询公网归属地，请稍后重试。', addressRows, 'error');
  } finally {
    clearTimeout(timeout);
    if (activeRequest === controller) activeRequest = undefined;
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  lookup();
});

input.addEventListener('input', () => input.removeAttribute('aria-invalid'));

for (const button of document.querySelectorAll('[data-example]')) {
  button.addEventListener('click', () => {
    input.value = button.dataset.example;
    form.requestSubmit();
    if (button.closest('.range-list')) {
      result.focus({ preventScroll: true });
      result.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
  });
}
