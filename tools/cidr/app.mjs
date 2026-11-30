import { setStatus, showRows } from '../tool-ui.mjs';
import { calculateSubnet } from './calculate.mjs';

const form = document.getElementById('cidr-form');
const input = document.getElementById('cidr-input');
const status = document.getElementById('cidr-status');
const results = document.getElementById('cidr-result');

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const subnet = calculateSubnet(input.value);
  if (!subnet) {
    input.setAttribute('aria-invalid', 'true');
    showRows(results, []);
    setStatus(status, '请输入有效的 IP 和前缀长度。IPv4 支持 /0–/32，IPv6 支持 /0–/128。', true);
    input.focus();
    return;
  }

  input.removeAttribute('aria-invalid');
  const rows = [
    ['网络前缀', `${subnet.first}/${subnet.prefix}`],
    ['起始地址', subnet.first],
    ['末尾地址', subnet.last],
    ['地址总数', subnet.addressCount.toLocaleString('zh-CN')],
  ];
  if (subnet.version === 4) {
    rows.push(['子网掩码', subnet.mask]);
    if (subnet.broadcast) rows.push(['广播地址', subnet.broadcast]);
    rows.push(['首个可用主机', subnet.firstUsable], ['末个可用主机', subnet.lastUsable]);
    rows.push(['可用主机数', subnet.usableCount.toLocaleString('zh-CN')]);
  }
  showRows(results, rows);
  setStatus(status, subnet.version === 4 && subnet.prefix === 31 ? 'IPv4 /31 按点对点链路计算，可用两个地址。' : `IPv${subnet.version} 计算结果`);
});

input.addEventListener('input', () => input.removeAttribute('aria-invalid'));

for (const example of document.querySelectorAll('[data-cidr]')) {
  example.addEventListener('click', () => {
    input.value = example.dataset.cidr;
    form.requestSubmit();
  });
}
