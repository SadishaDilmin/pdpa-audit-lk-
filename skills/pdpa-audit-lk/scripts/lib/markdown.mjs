export const escapeMarkdown = (value) => value.replace(/[\\`*_[\]<>|#]/g, '\\$&');
export const toCell = (value) => escapeMarkdown(value).replace(/\s*\n\s*/g, '<br>');
export const toLine = (value) => escapeMarkdown(value).replace(/\s*\n\s*/g, ' ');
export const toCode = (value) => `\`${value.replace(/[`\s]+/g, ' ')}\``;
export const toTable = (columns, rows) => [columns, columns.map(() => '---'), ...rows].map((cells) => `| ${cells.join(' | ')} |`).join('\n');
