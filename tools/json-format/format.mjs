export function formatJson(input, spaces) {
  // Validate without re-serializing, which can change large numbers and duplicate keys.
  JSON.parse(input);
  const tokens = input.match(/"[^"\\]*(?:\\.[^"\\]*)*"|[^\s{}\[\],:"]+|[{}\[\],:]/gs);
  if (spaces === 0) return tokens.join('');

  const indent = ' '.repeat(spaces);
  const output = [];
  let depth = 0;
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    switch (token) {
      case '{':
      case '[':
        output.push(token);
        if (tokens[index + 1] === '}' || tokens[index + 1] === ']') {
          output.push(tokens[index + 1]);
          index += 1;
        } else {
          depth += 1;
          output.push('\n', indent.repeat(depth));
        }
        break;
      case '}':
      case ']':
        depth -= 1;
        output.push('\n', indent.repeat(depth), token);
        break;
      case ',':
        output.push(token, '\n', indent.repeat(depth));
        break;
      case ':':
        output.push(': ');
        break;
      default:
        output.push(token);
    }
  }
  return output.join('');
}
