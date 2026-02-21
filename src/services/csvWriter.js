const fs = require('fs');
const path = require('path');

function escapeCsv(value) {
  if (value === null || value === undefined) {
    return '';
  }

  const stringValue = String(value);
  if (/[",\n]/.test(stringValue)) {
    return `"${stringValue.replace(/"/g, '""')}"`;
  }

  return stringValue;
}

async function writeCsv({ outputDir, filename, headers, rows }) {
  await fs.promises.mkdir(outputDir, { recursive: true });

  const filePath = path.join(outputDir, filename);
  const tempPath = `${filePath}.tmp`;

  const stream = fs.createWriteStream(tempPath, { encoding: 'utf8' });
  stream.write(`${headers.join(',')}\n`);

  for (const row of rows) {
    const line = headers.map((header) => escapeCsv(row[header])).join(',');
    stream.write(`${line}\n`);
  }

  await new Promise((resolve, reject) => {
    stream.end(() => resolve());
    stream.on('error', reject);
  });

  await fs.promises.rename(tempPath, filePath);
  return filePath;
}

module.exports = {
  writeCsv
};
