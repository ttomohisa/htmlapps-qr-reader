const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { fixture, images, fixtures, decoderCode, bundle, root } = require('./qr-test-harness.cjs');
const variants = process.env.QR_TEST_HTML ? [process.env.QR_TEST_HTML] : ['src/index.template.html', 'qr-reader.html', 'dist/index.html'];
const blank = {type:'image/png',width:264,height:264,data:new Uint8ClampedArray(264*264*4).fill(255)};
const tick = () => new Promise(resolve => setImmediate(resolve));
function paste(h, {items, files, target=h.document.body, defaultPrevented=false, ...extra}={}) {
  const event={target,defaultPrevented,clipboardData:{items:items ?? [],files:files ?? [],getData(){throw Error('Text must not be consumed');}},preventDefault(){this.defaultPrevented=true;},...extra};
  return {event,done:h.document.emit('paste',event)};
}
const imageItem = file => ({kind:'file',type:'image/png',getAsFile:()=>file});
function deferred() {let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};}
for (const html of variants) {
  test(`${html}: pinned decoder and network-blocking CSP remain intact`, () => {
    assert.equal(bundle.dependencies.jsqr.version,'1.4.0');
    assert.equal(crypto.createHash('sha256').update(decoderCode).digest('hex'),'bc40c8a15196236b2314db0856f72ca0b49980cd5413b8c852a7349f5fee0859');
    const source=fs.readFileSync(path.join(root,html),'utf8');
    if (html !== 'src/index.template.html') {
      const encoded=source.match(/const EMBEDDED_ASSET_BUNDLE_BASE64 = '([^']+)'/)[1];
      const embedded=JSON.parse(Buffer.from(encoded,'base64'));
      const bytes=Buffer.from(embedded.dependencies.jsqr.assets.main.base64,'base64');
      assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),'bc40c8a15196236b2314db0856f72ca0b49980cd5413b8c852a7349f5fee0859');
      const normalize=value=>value.replace(/const (APP_CONFIG|BUILD_MANIFEST|EMBEDDED_ASSET_BUNDLE_BASE64) = [^\n]+/g,'const $1 = metadata;');
      // Reconstruct the template using the same offline inputs and the actual build timestamp.
      const when=JSON.parse(source.match(/const BUILD_MANIFEST = (.*);/)[1]).generatedAtUtc;
      const script="$t=[IO.File]::ReadAllText((Join-Path $PWD 'src/index.template.html'));"+
        "$s=& ./scripts/expand-app-info.ps1 -Template $t -Timestamp $env:QR_BUILD_TIMESTAMP;"+
        "[Console]::Write([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($s)))";
      const assembled=require('node:child_process').execFileSync('pwsh',['-NoProfile','-Command',script],
        {cwd:root,env:{...process.env,QR_BUILD_TIMESTAMP:when}, encoding:'utf8'});
      // An archive has no Git metadata. Only a clean checkout can stamp a commit.
      const comparable=html=>normalize(html).replace(/\r/g,'')
        .replace(/data-revision="[0-9a-f]{40}"/g,'data-revision=""')
        .replace(/(https:\/\/github\.com\/ttomohisa\/htmlapps-qr-reader)\/tree\/[0-9a-f]{40}(?=["<])/g,'$1');
      assert.equal(comparable(source),comparable(Buffer.from(assembled,'base64').toString('utf8')));
    }
    assert.match(source,/connect-src 'none'/);assert.doesNotMatch(source,/navigator\.clipboard\.(?:read|readText)\s*\(/);
  });
  for (const elapsed of [0,500,1799,1800]) test(`${html}: same manual image reopens after ${elapsed} ms`, async () => {
    const h=fixture(html);await h.api.scanImageFile(images[0]);h.api.closeResult();h.time(100000+elapsed);
    await h.api.scanImageFile(images[0]);
    assert.equal(h.node('#resultDialog').open,true);assert.equal(h.node('#resultValue').textContent,fixtures[0].payload);
    assert.equal(h.api.state.history.length,1);h.api.closeResult();assert.equal(h.api.state.scanningPaused,false);
    assert.equal(h.metrics.bitmapCloses,2);
  });
  test(`${html}: camera cooldown keeps its exact 1800 ms boundary`, () => {
    const h=fixture(html);h.api.showResult('camera value','camera');h.api.closeResult();h.time(101799);
    h.api.showResult('camera value','camera');assert.equal(h.node('#resultDialog').open,false);assert.equal(h.api.state.scanningPaused,false);
    h.time(101800);h.api.showResult('camera value','camera');assert.equal(h.node('#resultDialog').open,true);
  });
  test(`${html}: history deduplication keeps 4000 ms boundary and 200-entry cap`, () => {
    const h=fixture(html);h.api.addHistory('same','image');h.time(103999);h.api.addHistory('same','image');assert.equal(h.api.state.history.length,1);
    h.time(107999);h.api.addHistory('same','image');assert.equal(h.api.state.history.length,2);
    for(let i=0;i<210;i++)h.api.addHistory(`value ${i}`,'image');assert.equal(h.api.state.history.length,200);assert.equal(h.api.state.history[0].data,'value 209');
  });
  test(`${html}: explicit image paste decodes locally and keeps manual rescan usable`, async () => {
    const h=fixture(html);const p=paste(h,{items:[imageItem(images[0])]});assert.equal(p.event.defaultPrevented,true);await p.done;
    assert.equal(h.node('#resultValue').textContent,fixtures[0].payload);assert.equal(h.api.state.currentResult.source,'image');h.api.closeResult();
    const again=paste(h,{items:[imageItem(images[0])]});await again.done;assert.equal(h.node('#resultDialog').open,true);
    h.api.closeResult();assert.equal(h.api.state.scanningPaused,false);assert.equal(h.metrics.cameraCalls,0);assert.equal(h.metrics.openCalls,0);
  });
  test(`${html}: accepts first usable image only and supports files-only clipboard`, async () => {
    const h=fixture(html);const p=paste(h,{items:[imageItem(null),imageItem(images[0]),imageItem(images[1])],files:[images[1]]});await p.done;
    assert.equal(p.event.defaultPrevented,true);assert.equal(h.node('#resultValue').textContent,fixtures[0].payload);assert.equal(h.metrics.decoderCalls,1);h.api.closeResult();
    const fallback=paste(h,{files:[images[1]]});await fallback.done;assert.equal(h.node('#resultValue').textContent,fixtures[1].payload);
  });
  test(`${html}: text, unsupported, null and consumed paste remain untouched`, async () => {
    const h=fixture(html);
    for(const args of [{items:[{kind:'string',type:'text/plain',getAsString(){throw Error('must not consume text');}}]}, {files:[{type:'application/pdf'}]}, {items:[imageItem(null)]}, {clipboardData:null}, {items:[imageItem(images[0])],defaultPrevented:true}]) {
      const p=paste(h,args);await p.done;assert.equal(p.event.defaultPrevented,!!args.defaultPrevented);
    }
    assert.equal(h.metrics.decoderCalls,0);assert.equal(h.api.state.scanningPaused,false);
  });
  test(`${html}: editable targets, active controls and open dialogs keep their paste`, async () => {
    const h=fixture(html);
    const editable=new h.Element();editable.isContentEditable=true;
    for(const target of [new h.Element('input'),new h.Element('textarea'),new h.Element('select'),editable]) {
      const p=paste(h,{items:[imageItem(images[0])],target});await p.done;assert.equal(p.event.defaultPrevented,false);
    }
    h.document.activeElement=new h.Element('input');let p=paste(h,{items:[imageItem(images[0])]});await p.done;assert.equal(p.event.defaultPrevented,false);h.document.activeElement=null;
    p=paste(h,{items:[imageItem(images[0])],composedPath:()=>[editable,h.document.body]});await p.done;assert.equal(p.event.defaultPrevented,false);
    for(const id of ['#resultDialog','#helpDialog','#historyDialog','#confirmDialog']) {h.node(id).open=true;p=paste(h,{items:[imageItem(images[0])]});await p.done;assert.equal(p.event.defaultPrevented,false);h.node(id).open=false;}
    assert.equal(h.metrics.decoderCalls,0);
  });
  test(`${html}: concurrent manual inputs leave first image in control`, async () => {
    const gate=deferred(),h=fixture(html,{bitmapGate:gate.promise});const first=paste(h,{items:[imageItem(images[0])]});
    const second=paste(h,{items:[imageItem(images[1])]});assert.equal(second.event.defaultPrevented,false);
    const picker=h.api.scanImageFile(images[1]);gate.resolve();await picker;await first.done;await second.done;
    assert.equal(h.node('#resultValue').textContent,fixtures[0].payload);assert.equal(h.metrics.bitmapCloses,1);assert.equal(h.metrics.decoderCalls,1);
  });
  test(`${html}: blank, corrupt and canceled manual images recover`, async () => {
    const h=fixture(html);await h.api.scanImageFile(undefined);assert.equal(h.metrics.decoderCalls,0);assert.equal(h.api.state.scanningPaused,false);
    for(const file of [blank,{type:'image/png',invalid:true}]) {const p=paste(h,{items:[imageItem(file)]});await p.done;assert.equal(p.event.defaultPrevented,true);assert.equal(h.node('#resultDialog').open,false);assert.equal(h.api.state.scanningPaused,false);}
    assert.equal(h.metrics.bitmapCloses,1);assert.equal(h.node('#toast').textContent,'Could not read the image');
    await h.api.scanImageFile(images[0]);assert.equal(h.node('#resultDialog').open,true);
  });
  test(`${html}: safe and unsafe QR payloads display without navigation`, async () => {
    const h=fixture(html);for(const index of [2,3]) {const p=paste(h,{items:[imageItem(images[index])]});await p.done;assert.equal(h.node('#resultValue').textContent,fixtures[index].payload);assert.equal(h.node('#openResultButton').classList.contains('hidden'),index===3);h.api.closeResult();}
    assert.equal(h.metrics.openCalls,0);assert.equal(h.metrics.cameraCalls,0);
  });
  for (const manual of [images[0],blank]) test(`${html}: in-flight camera decoding cannot supersede a manual image (${manual===blank?'blank':'QR'})`, async () => {
    const gate=deferred(),h=fixture(html);let calls=0;
    h.api.setNativeDetector({detect:()=>++calls===1?gate.promise:Promise.resolve([])});h.api.enableCamera();
    const camera=h.api.scanLoop(1000);await tick();
    const p=paste(h,{items:[imageItem(manual)]});await p.done;
    if(manual!==blank)h.api.closeResult();
    gate.resolve([{rawValue:'stale camera frame'}]);await camera;
    assert.equal(h.node('#resultDialog').open,false);
    assert.equal(h.api.state.history.some(item=>item.data==='stale camera frame'),false);
    assert.equal(h.api.state.scanningPaused,false);
  });
  test(`${html}: result dismissal cannot unpause an active image job`, async () => {
    const gate=deferred(),h=fixture(html,{bitmapGate:gate.promise});const scan=h.api.scanImageFile(images[0]);
    h.api.closeResult();assert.equal(h.api.state.scanningPaused,true);gate.resolve();await scan;
    assert.equal(h.node('#resultDialog').open,true);h.api.closeResult();assert.equal(h.api.state.scanningPaused,false);
  });
  test(`${html}: failed image keeps an already open result paused`, async () => {
    const h=fixture(html);h.api.showResult('existing result','camera');await h.api.scanImageFile(blank);
    assert.equal(h.node('#resultDialog').open,true);assert.equal(h.api.state.scanningPaused,true);
    h.api.closeResult();assert.equal(h.api.state.scanningPaused,false);
  });
  test(`${html}: fallback image decoder revokes every local object URL`, async () => {
    const h=fixture(html,{imageFallback:true});for(const file of [images[0],blank,{invalid:true,type:'image/png'}]) {
      const p=paste(h,{items:[imageItem(file)]});await p.done;h.api.closeResult();
    }
    assert.equal(h.metrics.objectUrlCreates,3);assert.equal(h.metrics.objectUrlRevokes,3);assert.equal(h.metrics.bitmapCloses,0);
    assert.equal(h.api.state.scanningPaused,false);
  });
  test(`${html}: missing camera offers a localized image fallback and retry without errors`, async () => {
    const h = fixture(html, { language: 'ja' });
    const devices = h.context.navigator.mediaDevices;
    devices.getUserMedia = async () => { throw new DOMException('No device', 'NotFoundError'); };
    const panel = h.node('#cameraError');
    const body = h.node('#cameraErrorText');
    await h.api.startCamera();
    assert.equal(panel.classList.contains('show'), true);
    assert.match(body.textContent, /カメラが見つかりません.*画像.*再試行/);
    await h.node('#mobileLanguageButton').click();
    assert.match(body.textContent, /No camera found.*image.*retry/i);
    await h.api.scanImageFile(images[0]);
    assert.equal(h.node('#resultValue').textContent, fixtures[0].payload);
    h.api.closeResult();

    devices.getUserMedia = async () => ({ getTracks: () => [], getVideoTracks: () => [] });
    devices.enumerateDevices = async () => [];
    await h.node('#retryCameraButton').click();
    assert.equal(panel.classList.contains('show'), false);
    assert.ok(h.node('#video').srcObject);
    assert.deepEqual(h.logs, []);
  });

  test(`${html}: camera errors remain actionable after retry and language changes`, async () => {
    const h = fixture(html);
    const devices = h.context.navigator.mediaDevices;
    const body = h.node('#cameraErrorText');
    for (const [name, key] of [
      ['NotAllowedError', 'cameraPermissionDenied'],
      ['SecurityError', 'cameraPermissionDenied'],
      ['NotReadableError', 'cameraUnavailableBody'],
    ]) {
      const error = new DOMException('Camera failure', name);
      devices.getUserMedia = async () => { throw error; };
      await h.api.startCamera();
      assert.equal(body.textContent, h.api.t(key));
      await h.node('#languageButton').click();
      assert.equal(body.textContent, h.api.t(key));
      assert.deepEqual(h.logs.splice(0), [String(error)]);
    }
    devices.getUserMedia = undefined;
    await h.api.startCamera();
    await h.node('#languageButton').click();
    assert.equal(body.textContent, h.api.t('cameraNotSupported'));
    assert.deepEqual(h.logs, []);
  });

  test(`${html}: a playback NotFoundError is reported after the camera was acquired`, async () => {
    const h = fixture(html);
    const error = new DOMException('Playback failure', 'NotFoundError');
    let stopped = false;
    h.context.navigator.mediaDevices.getUserMedia = async () => ({
      getTracks: () => [{ stop() { stopped = true; } }],
    });
    h.node('#video').play = async () => { throw error; };
    await h.api.startCamera();
    assert.equal(stopped, true);
    assert.deepEqual(h.logs, [String(error)]);
    assert.equal(h.node('#cameraErrorText').textContent, h.api.t('cameraUnavailableBody'));
  });

  for(const pendingImage of [false,true]) test(`${html}: camera startup preserves ${pendingImage?'pending image':'open image result'} pause`, async () => {
    const cameraGate=deferred(),imageGate=deferred(),h=fixture(html,pendingImage?{bitmapGate:imageGate.promise}:{});
    h.context.navigator.mediaDevices.getUserMedia=()=>cameraGate.promise;
    h.context.navigator.mediaDevices.enumerateDevices=async()=>[];
    const startup=h.api.startCamera();await tick();
    const p=paste(h,{items:[imageItem(images[0])]});
    if(!pendingImage)await p.done;
    cameraGate.resolve({getTracks:()=>[],getVideoTracks:()=>[]});await startup;
    assert.equal(h.api.state.scanningPaused,true);
    if(pendingImage){imageGate.resolve();await p.done;}
    h.node('#video').readyState=2;
    h.api.setNativeDetector({detect:async()=>[{rawValue:'camera must not replace result'}]});
    await h.api.scanLoop(1000);
    assert.equal(h.node('#resultValue').textContent,fixtures[0].payload);
    assert.equal(h.node('#resultDialog').open,true);assert.equal(h.api.state.history.length,1);
    h.api.closeResult();assert.equal(h.api.state.scanningPaused,false);
  });
  test(`${html}: paste help is available in Japanese and English`, () => {
    assert.match(fixture(html).api.t('helpStep2'),/paste/i);assert.match(fixture(html,{language:'ja'}).api.t('helpStep2'),/貼り付け/);
  });
}

// Regressions: changing a language label/target, Help title, or the local badge
// must fail against the actual applyLanguage function and click handlers.
for (const html of variants) for (const initial of ['ja', 'en']) {
  for (const control of ['languageButton', 'mobileLanguageButton']) {
    test(`${html}: ${initial} ${control} keeps both headers localized through repeated switches`, async () => {
      const h = fixture(html, {language: initial});
      h.api.applyLanguage();
      let language = initial;
      for (let step = 0; step < 5; step++) {
        const ja = language === 'ja';
        assert.equal(h.document.documentElement.lang, language);
        for (const id of ['languageButton', 'mobileLanguageButton']) {
          const button = h.node('#' + id);
          assert.equal(button.textContent, ja ? 'EN' : 'JA');
          assert.equal(button.getAttribute('aria-label'), ja ? '英語に切り替え' : 'Switch to Japanese');
          assert.equal(button.title, ja ? '英語に切り替え' : 'Switch to Japanese');
        }
        for (const id of ['helpButton', 'mobileHelpButton', 'closeHelpButton']) {
          const label = id === 'closeHelpButton' ? (ja ? '閉じる' : 'Close') : (ja ? '使い方と注意事項' : 'How to use & notes');
          assert.equal(h.node('#' + id).getAttribute('aria-label'), label);
          assert.equal(h.node('#' + id).title, label);
        }
        const badge = h.document.querySelectorAll('[data-i18n]').find(el => el.dataset.i18n === 'localBadge');
        assert.equal(badge.textContent, ja ? '完全ローカル処理' : 'Fully local processing');
        await h.node('#' + control).click();
        language = ja ? 'en' : 'ja';
        assert.equal(h.storage.get('htmlapps-qr-reader:language'), language);
      }
    });
  }
  test(`${html}: ${initial} desktop and mobile Help can repeatedly open and close`, async () => {
    const h = fixture(html, {language: initial}); h.api.applyLanguage();
    for (const id of ['helpButton', 'mobileHelpButton', 'helpButton']) {
      await h.node('#' + id).click(); assert.equal(h.node('#helpDialog').open, true);
      await h.node('#closeHelpButton').click(); assert.equal(h.node('#helpDialog').open, false);
    }
    await h.node('#helpButton').click();
    await h.node('#helpDialog').emit('click', {clientX: 401, clientY: 801});
    assert.equal(h.node('#helpDialog').open, false);
  });
}

// Camera accessibility labels must follow the selected language even when no
// camera stream exists. These tests never invoke a camera-permission boundary.
for (const html of variants) for (const initial of ['ja', 'en']) {
  for (const [id, jaLabel, enLabel] of [
    ['video', 'カメラプレビュー', 'Camera preview'],
    ['zoomResetButton', 'ズームを1倍に戻す', 'Reset zoom to 1×'],
    ['zoomRange', 'ズーム', 'Zoom'],
    ['toolbar', 'カメラ操作', 'Camera controls']
  ]) {
    test(`${html}: ${initial} camera ${id} accessible label follows repeated switches`, async () => {
      const h = fixture(html, {language: initial}); h.api.applyLanguage();
      const element = id === 'toolbar'
        ? h.document.querySelectorAll('[role]').find(el => el.getAttribute('role') === 'toolbar')
        : h.node('#' + id);
      assert.ok(element);
      let language = initial;
      for (let step = 0; step < 5; step++) {
        assert.equal(element.getAttribute('aria-label'), language === 'ja' ? jaLabel : enLabel);
        await h.node(step % 2 ? '#mobileLanguageButton' : '#languageButton').click();
        language = language === 'ja' ? 'en' : 'ja';
      }
      assert.equal(h.metrics.cameraCalls, 0);
    });
  }
  test(`${html}: ${initial} zoom value description follows language without changing zoom`, async () => {
    const h = fixture(html, {language: initial}); h.api.applyLanguage();
    const slider = h.node('#zoomRange'); slider.value = '2.4';
    await slider.emit('input'); slider.focus();
    let language = initial;
    for (let step = 0; step < 5; step++) {
      assert.equal(slider.value, '2.4');
      assert.equal(slider.getAttribute('aria-valuetext'), `2.4× · ${language === 'ja' ? 'デジタルズーム' : 'Digital zoom'}`);
      assert.equal(h.document.activeElement, slider);
      await h.node('#languageButton').click(); language = language === 'ja' ? 'en' : 'ja';
    }
    await h.node('#zoomResetButton').click();
    assert.equal(slider.value, '1');
    assert.equal(slider.getAttribute('aria-valuetext'), `1.0× · ${language === 'ja' ? 'デジタルズーム' : 'Digital zoom'}`);
    assert.equal(h.metrics.cameraCalls, 0);
  });
}
