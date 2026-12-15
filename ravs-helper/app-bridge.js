// Runs inside the PSM Vaccine Clinic app page (and the B12 & Travel site, for patient searches only). Passes RAVS jobs to the helper and results back to the app.
(function () {
  if (window.__psmBridge) return;
  window.__psmBridge = true;
  // Only the clinic app the helper is linked to (checked by the helper from the tab's address) gets any patient details.
  // The B12 & Travel site (marker psm-b12-travel) may only search RAVS for a patient's details.
  let trusted = false, refused = false, asking = false;
  const kind = () => document.getElementById('psm-clinic-app') ? 'clinic' : document.getElementById('psm-b12-travel') ? 'b12' : '';
  const isApp = () => trusted && !!kind();
  const isClinic = () => isApp() && kind() === 'clinic';
  const B12_ALLOWED = ['app-hello', 'app-lookup', 'app-lookup-cancel', 'app-lookup-ack', 'app-show-ravs', 'app-ravs-status'];
  function checkApp() {
    if (trusted || refused || asking || !kind()) return;
    asking = true;
    chrome.runtime.sendMessage({ type: 'check-app', app: kind() }, res => {
      asking = false;
      if (chrome.runtime.lastError || !res) return;
      if (res.ok) { trusted = true; announce(); sendDone(); sendLookups(); sendVaccinators(); seen(); }
      else { refused = true; if (res.why) window.postMessage({ psm: 'ext-error', message: res.why }, '*'); }
    });
  }

  function announce() { if (isApp()) window.postMessage({ psm: 'ext-ready', version: chrome.runtime.getManifest().version }, '*'); }
  function sendLookups() {
    if (!isApp()) return;
    chrome.storage.local.get({ lookups: [] }, ({ lookups }) => {
      if (lookups.length) window.postMessage({ psm: 'ext-lookup', results: lookups }, '*');
    });
  }
  function sendDone() {
    if (!isClinic()) return;
    chrome.storage.local.get({ done: [] }, ({ done }) => {
      if (done.length) window.postMessage({ psm: 'ext-done', results: done }, '*');
    });
  }

  function sendVaccinators() {
    if (!isClinic()) return;
    chrome.storage.local.get({ ravsVaccinators: null }, ({ ravsVaccinators }) => {
      if (ravsVaccinators) window.postMessage({ psm: 'ext-vaccinators', names: ravsVaccinators.names, emails: ravsVaccinators.emails || {}, at: ravsVaccinators.at }, '*');
    });
  }

  function onMessage(ev) {
    if (ev.source !== window || !ev.data || !isApp()) return;
    try { handle(ev.data); } catch (e) {
      // After the helper is updated or reloaded, this copy can no longer reach it until the page is reloaded.
      window.postMessage({ psm: 'ext-error', message: String(e && e.message || e) }, '*');
    }
  }
  // Apps Script writes the app into this frame with document.write, which removes listeners added before it.
  // Adding the same listener again does nothing while it is still attached, so keep re-adding it.
  window.addEventListener('message', onMessage);
  setInterval(() => { window.addEventListener('message', onMessage); checkApp(); }, 500);
  function handle(d) {
    if (!isClinic() && !B12_ALLOWED.includes(d.psm)) return;
    if (d.psm === 'app-hello') { announce(); sendDone(); sendLookups(); sendVaccinators(); }
    // A patient search: goes ahead of waiting vaccinations, but never interrupts one already being filled.
    if (d.psm === 'app-lookup' && d.job && d.job.id) {
      chrome.storage.local.get({ queue: [], current: null }, ({ queue, current }) => {
        const job = Object.assign({}, d.job, { lookup: true, vaccine: 'Patient search' });
        const rest = queue.filter(j => j.id !== job.id && !j.lookup);
        const at = current ? rest.findIndex(j => j.id === current) + 1 : 0;
        rest.splice(at, 0, job);
        const busy = current && current !== job.id && !(queue.find(j => j.id === current) || {}).lookup;
        chrome.storage.local.set({ queue: rest, paused: false }, () => {
          window.postMessage({ psm: 'ext-lookup-started', id: job.id, status: busy ? 'Waiting: the RAVS Helper is filling in a vaccination. The search starts once that one is saved or skipped.' : '' }, '*');
          chrome.runtime.sendMessage({ type: 'open-ravs', focus: false });
        });
      });
    }
    // RAVS check: the helper fetches this pharmacy's report from RAVS's Reports pages.
    if (d.psm === 'app-export' && d.job && d.job.id) {
      chrome.storage.local.set({ exportJob: Object.assign({}, d.job, { startedAt: Date.now() }), exportResult: null }, () => {
        window.postMessage({ psm: 'ext-export-status', id: d.job.id, text: 'Sent to the RAVS Helper' }, '*');
        chrome.runtime.sendMessage({ type: 'open-ravs', focus: false, export: true });
      });
    }
    if (d.psm === 'app-export-cancel') chrome.storage.local.set({ exportJob: null });
    if (d.psm === 'app-export-ack') chrome.storage.local.set({ exportResult: null });
    if (d.psm === 'app-show-ravs') chrome.runtime.sendMessage({ type: 'open-ravs', focus: true });
    if (d.psm === 'app-side-by-side') chrome.runtime.sendMessage({ type: 'side-by-side', screen: d.screen }, res => { if (res && !res.ok) window.postMessage({ psm: 'ext-side-by-side-failed', message: res.error }, '*'); });
    if (d.psm === 'app-ravs-status') chrome.runtime.sendMessage({ type: 'ravs-status' }, res => window.postMessage({ psm: 'ext-ravs-status', state: (res && res.state) || 'closed' }, '*'));
    if (d.psm === 'app-lookup-cancel' && d.id) {
      chrome.storage.local.get({ queue: [], current: null }, ({ queue, current }) => {
        chrome.storage.local.set(Object.assign({ queue: queue.filter(j => j.id !== d.id) }, current === d.id ? { current: null, stage: null } : {}));
      });
    }
    if (d.psm === 'app-lookup-ack' && Array.isArray(d.ids)) {
      chrome.storage.local.get({ lookups: [] }, ({ lookups }) => {
        chrome.storage.local.set({ lookups: lookups.filter(x => !d.ids.includes(x.id)) });
      });
    }
    if (d.psm === 'app-queue' && Array.isArray(d.jobs)) {
      chrome.storage.local.get({ queue: [] }, ({ queue }) => {
        const have = new Set(queue.map(j => j.id));
        const add = d.jobs.filter(j => !have.has(j.id));
        chrome.storage.local.set({ queue: queue.concat(add), paused: false }, () => {
          window.postMessage({ psm: 'ext-queued', added: add.length, total: queue.length + add.length }, '*');
          chrome.runtime.sendMessage({ type: 'open-ravs' });
        });
      });
    }
    if (d.psm === 'app-ack' && Array.isArray(d.ids)) {
      chrome.storage.local.get({ done: [] }, ({ done }) => {
        chrome.storage.local.set({ done: done.filter(x => !d.ids.includes(x.id)) });
      });
    }
  }
  chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.done) sendDone(); if (area === 'local' && ch.lookups) sendLookups(); if (area === 'local' && ch.ravsVaccinators) sendVaccinators();
    const es = area === 'local' && ch.exportStatus && ch.exportStatus.newValue;
    if (es && isClinic()) window.postMessage({ psm: 'ext-export-status', id: es.id, text: es.text }, '*');
    const er = area === 'local' && ch.exportResult && ch.exportResult.newValue;
    if (er && isClinic()) window.postMessage(Object.assign({ psm: 'ext-export' }, er), '*');
    const ls = area === 'local' && ch.lookupStatus && ch.lookupStatus.newValue;
    if (ls && isApp()) window.postMessage({ psm: 'ext-lookup-status', id: ls.id, text: ls.text }, '*');
  });
  // Lets the RAVS tab know the clinic app is open, so it keeps RAVS logged in only while it is.
  const seen = () => { if (isApp()) chrome.storage.local.set({ appSeenAt: Date.now() }); };
  seen(); setInterval(seen, 60 * 1000);
  checkApp();
  setTimeout(() => { announce(); sendDone(); sendLookups(); }, 1500);
})();
