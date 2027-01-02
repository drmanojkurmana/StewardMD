const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const read = file => require('node:fs').readFileSync(file, 'utf8');

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 640 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setContent('<body></body>');
    await page.addStyleTag({ path: 'endoreport.css' });
    await page.evaluate(() => {
      window.ENDOREPORT_STORE = {
        auditLines: async () => [],
        setSetting: async (key, value) => { window[key] = structuredClone(value); },
        getSetting: async key => window[key]
      };
      window.SMD_NATIVE = { WHISPER_MODELS: {
        'future-1': { file: 'future.bin', sha256: 'a'.repeat(64), bytes: 3000000 }
      } };
    });
    await page.addScriptTag({ path: 'endoreport-voice.js' });
    await page.addScriptTag({ content: read('endoreport.js').replace('G.ENDOREPORT = {', 'G.ENDOREPORT = { renderSettings, loadSettings,') });
    const reopen = () => page.evaluate(async () => {
      await ENDOREPORT.loadSettings();
      ENDOREPORT.renderSettings();
      document.querySelector('#smdEndoreport').classList.add('on');
    });
    await reopen();
    const picker = page.getByLabel('Offline voice model');
    assert.equal(await picker.inputValue(), '');
    await picker.selectOption('future-1');
    await page.evaluate(() => document.querySelector('#erpSetForm').requestSubmit());
    await reopen();
    assert.equal(await picker.inputValue(), 'future-1');
    assert.ok(await picker.evaluate(el => el.getBoundingClientRect().right <= innerWidth));
    await page.evaluate(() => { delete SMD_NATIVE.WHISPER_MODELS['future-1']; });
    await reopen();
    assert.equal(await picker.inputValue(), '');
    assert.deepEqual(errors, []);
    console.log('Model selection, persistence, phone width and retired model passed');
  } finally { await browser.close(); }
})();
