import { setStatus, showRows } from '../tool-ui.mjs';
import { formatTimestamp, parseUnixTimestamp, parseWallTime } from './convert.mjs';

const unixForm = document.getElementById('unix-form');
const unixInput = document.getElementById('unix-input');
const unit = document.getElementById('unix-unit');
const timeForm = document.getElementById('time-form');
const timeInput = document.getElementById('time-input');
const zone = document.getElementById('time-zone');
const status = document.getElementById('time-status');
const results = document.getElementById('time-result');

function renderTimestamp(ms, input, errorText) {
  unixInput.removeAttribute('aria-invalid');
  timeInput.removeAttribute('aria-invalid');
  if (ms === null) {
    input.setAttribute('aria-invalid', 'true');
    showRows(results, []);
    setStatus(status, errorText, true);
    input.focus();
    return;
  }

  const values = formatTimestamp(ms);
  showRows(results, [
    ['Unix 秒', values.seconds],
    ['Unix 毫秒', values.milliseconds],
    ['UTC', values.utc],
    ['东八区（UTC+8）', values.eastEight],
  ]);
  setStatus(status, '转换完成。');
}

unixForm.addEventListener('submit', (event) => {
  event.preventDefault();
  renderTimestamp(parseUnixTimestamp(unixInput.value, unit.value), unixInput, '请输入所选单位的有效时间戳。秒最多保留 3 位小数，毫秒使用整数。');
});

timeForm.addEventListener('submit', (event) => {
  event.preventDefault();
  renderTimestamp(parseWallTime(timeInput.value, zone.value), timeInput, '请输入有效日期和时间，例如 2026-11-30 08:30:00。');
});

for (const input of [unixInput, timeInput]) {
  input.addEventListener('input', () => input.removeAttribute('aria-invalid'));
}

document.getElementById('use-now').addEventListener('click', () => {
  unixInput.value = String(Date.now());
  unit.value = 'milliseconds';
  unixForm.requestSubmit();
});
