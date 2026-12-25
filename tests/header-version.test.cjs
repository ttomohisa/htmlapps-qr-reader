const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, process.env.QR_TEST_HTML || 'src/index.template.html'), 'utf8');
test('camera and desktop headers leave room for the title and controls, with the version in Help and the footer', () => {
  assert.doesNotMatch(html, /id="(?:mobileV|v)ersionBadge"/);
  assert.match(html, /<div class="mobile-camera-title"><span id="mobileTitle">[^<]+<\/span><\/div>/);
  assert.match(html, /#mobileTitle\s*\{[^}]*overflow:\s*hidden[^}]*text-overflow:\s*ellipsis/);
  const cfg=JSON.parse(fs.readFileSync(path.join(root,'app.config.json'),'utf8'));
  const built=fs.readFileSync(path.join(root,'dist/index.html'),'utf8');
  const footer=built.match(/<footer\b[\s\S]*?<\/footer>/)[0];
  const help=built.match(/<dialog\b[^>]*id="helpDialog"[\s\S]*?<\/dialog>/)[0];
  assert.ok(footer.includes('v'+cfg.version));
  assert.ok(help.includes('>'+cfg.version+'</dd>'));
  assert.ok(help.includes('jsQR 1.4.0 (Apache-2.0)'));
  assert.ok(help.includes('END OF TERMS AND CONDITIONS'));
});
