const fs = require('fs');
const path = require('path');
const { writeCsv } = require('../../src/services/csvWriter');

describe('csvWriter', () => {
  const outputDir = path.join(__dirname, '..', '..', 'tmp-test-output');

  afterAll(async () => {
    await fs.promises.rm(outputDir, { recursive: true, force: true });
  });

  test('writes CSV with headers and escaped values', async () => {
    const filePath = await writeCsv({
      outputDir,
      filename: 'sample.csv',
      headers: ['id', 'name', 'email'],
      rows: [{ id: 1, name: 'Alice, "A"', email: 'alice@example.com' }]
    });

    const content = await fs.promises.readFile(filePath, 'utf8');
    expect(content).toContain('id,name,email');
    expect(content).toContain('1,"Alice, ""A""",alice@example.com');
  });
});
