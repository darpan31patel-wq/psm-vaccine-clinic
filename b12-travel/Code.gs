/**
 * PSM B12 & Travel: register B12 injections and travel vaccines, then follow patients up when the next dose is due.
 * A separate site from the flu and COVID clinic. Paste this file into the Apps Script project of its own Google Sheet.
 * The screen (Index.html) is loaded from GitHub, so updates go live without pasting again.
 */
const JABS = 'Jabs';
const SETTINGS = 'Settings';
const CHANGES = 'Changes';
const TZ = 'Europe/London';
const COLS = ['id', 'date', 'time', 'surname', 'given', 'dob', 'gender', 'nhs', 'address', 'postcode', 'phone', 'email',
  'vaccine', 'product', 'batch', 'dose', 'site', 'paidBy', 'givenBy', 'nextDue', 'note',
  'followUp', 'followUpAt', 'followUpBy', 'enteredBy', 'status', 'updatedAt'];
const CHANGE_COLS = ['When', 'Who', 'Action', 'Jab id', 'Patient', 'Field', 'Was', 'Now'];
const UPDATE_URL = 'https://raw.githubusercontent.com/darpan31patel-wq/psm-vaccine-clinic/main/b12-travel/Index.html';
const BACKUP_FOLDER = 'PSM B12 and Travel backups';
const KEEP_BACKUPS = 30;

function doGet() {
  setup_();
  return HtmlService.createHtmlOutput(screenHtml_())
    .setTitle('PSM B12 & Travel')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
// The latest screen from GitHub (cached 5 minutes); the pasted Index file if GitHub can't be reached.
function screenHtml_() {
  const local = () => HtmlService.createHtmlOutputFromFile('Index').getContent();
  const cache = CacheService.getScriptCache();
  const hit = cache.get('screen');
  if (hit) return hit;
  try {
    const res = UrlFetchApp.fetch(UPDATE_URL, { muteHttpExceptions: true });
    const html = res.getContentText();
    if (res.getResponseCode() !== 200 || html.indexOf('psm-b12-travel') < 0) return local();
    if (html.length < 90000) cache.put('screen', html, 300);
    return html;
  } catch (e) { return local(); }
}

function setup_() {
  const ss = SpreadsheetApp.getActive();
  if (!ss.getSheetByName(JABS)) {
    const sh = ss.insertSheet(JABS);
    if (sh.getMaxColumns() < COLS.length) sh.insertColumnsAfter(sh.getMaxColumns(), COLS.length - sh.getMaxColumns());
    sh.getRange(1, 1, 1, COLS.length).setValues([COLS]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.getRange(1, 1, sh.getMaxRows(), COLS.length).setNumberFormat('@'); // NHS numbers, dates and phones stay as typed
  }
  if (!ss.getSheetByName(SETTINGS)) {
    const st = ss.insertSheet(SETTINGS);
    st.getRange('A1').setValue('Settings are edited from the site. Do not change cell A2 by hand.');
    st.getRange('A2').setValue('{}');
  }
  if (!ss.getSheetByName(CHANGES)) {
    const ch = ss.insertSheet(CHANGES);
    ch.getRange(1, 1, 1, CHANGE_COLS.length).setValues([CHANGE_COLS]).setFontWeight('bold');
    ch.setFrozenRows(1);
    ch.getRange('A:H').setNumberFormat('@');
  }
}
function lock_(fn) {
  const l = LockService.getScriptLock();
  l.waitLock(20000);
  try { const out = fn(); const p = PropertiesService.getScriptProperties(); p.setProperty('version', String(version_() + 1)); return out; }
  finally { l.releaseLock(); }
}
function version_() { return Number(PropertiesService.getScriptProperties().getProperty('version') || 0); }
function sheet_() { setup_(); return SpreadsheetApp.getActive().getSheetByName(JABS); }
function readAll_() {
  const sh = sheet_(), n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, COLS.length).getDisplayValues().map(row => { const o = {}; COLS.forEach((c, i) => o[c] = row[i]); return o; });
}
function settings_() {
  try { return JSON.parse(SpreadsheetApp.getActive().getSheetByName(SETTINGS).getRange('A2').getValue() || '{}'); } catch (e) { return {}; }
}
function log_(who, action, row, field, was, now) {
  const ch = SpreadsheetApp.getActive().getSheetByName(CHANGES);
  const cut = v => { v = v == null ? '' : String(v); return v.length > 2000 ? v.slice(0, 2000) + '…' : v; };
  ch.appendRow([Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss'), cut(who), action, row.id, cut(`${row.surname || ''}, ${row.given || ''}`), field, cut(was), cut(now)]);
}

/* ---------- API used by Index.html ---------- */
function apiBoard(clientVersion) {
  const v = version_();
  if (clientVersion === v) return { unchanged: true, version: v };
  const p = PropertiesService.getScriptProperties();
  return { version: v, rows: readAll_().filter(r => r.status !== 'deleted'), settings: settings_(), backupAt: p.getProperty('backupAt') || '' };
}
function apiAdd(row, who) {
  return lock_(() => {
    const sh = sheet_(), n = sh.getLastRow() - 1;
    const have = n > 0 ? sh.getRange(2, 1, n, 1).getValues().map(r => String(r[0])) : [];
    if (have.indexOf(String(row.id)) >= 0) return { ok: true, already: true }; // a save sent twice is kept once
    row.status = 'ok'; row.updatedAt = new Date().toISOString();
    sh.getRange(sh.getLastRow() + 1, 1, 1, COLS.length).setValues([COLS.map(c => row[c] == null ? '' : String(row[c]))]);
    log_(who, 'Added', row, 'vaccine', '', row.vaccine);
    return { ok: true };
  });
}
function apiUpdate(id, patch, who) {
  return lock_(() => {
    const sh = sheet_(), n = sh.getLastRow() - 1;
    if (n < 1) return { ok: false };
    const i = sh.getRange(2, 1, n, 1).getValues().map(r => String(r[0])).indexOf(String(id));
    if (i < 0) return { ok: false };
    const range = sh.getRange(i + 2, 1, 1, COLS.length), row = range.getDisplayValues()[0];
    const before = {}; COLS.forEach((c, j) => before[c] = row[j]);
    Object.keys(patch).forEach(k => {
      const col = COLS.indexOf(k);
      if (col < 0 || k === 'id' || k === 'updatedAt') return;
      const val = String(patch[k] == null ? '' : patch[k]);
      if (row[col] === val) return;
      log_(who, k === 'status' && val === 'deleted' ? 'Deleted' : 'Changed', before, k, row[col], val);
      row[col] = val;
    });
    row[COLS.indexOf('updatedAt')] = new Date().toISOString();
    range.setValues([row]);
    return { ok: true };
  });
}
function apiSaveSettings(s, who) {
  return lock_(() => {
    SpreadsheetApp.getActive().getSheetByName(SETTINGS).getRange('A2').setValue(JSON.stringify(s || {}));
    log_(who, 'Settings', { id: '', surname: '', given: '' }, 'settings', '', '');
    return { ok: true };
  });
}

/* ---------- Nightly backup: a copy of the sheet in Drive, newest 30 kept. Run turnOnBackups once. ---------- */
function turnOnBackups() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'nightlyBackup').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('nightlyBackup').timeBased().everyDays(1).atHour(22).create();
  nightlyBackup();
}
function nightlyBackup() {
  const found = DriveApp.getFoldersByName(BACKUP_FOLDER);
  const folder = found.hasNext() ? found.next() : DriveApp.createFolder(BACKUP_FOLDER);
  const ss = SpreadsheetApp.getActive();
  DriveApp.getFileById(ss.getId()).makeCopy(`${ss.getName()} backup ${Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm')}`, folder);
  const files = []; const it = folder.getFiles(); while (it.hasNext()) files.push(it.next());
  files.sort((a, b) => b.getDateCreated() - a.getDateCreated()).slice(KEEP_BACKUPS).forEach(f => f.setTrashed(true));
  PropertiesService.getScriptProperties().setProperty('backupAt', Utilities.formatDate(new Date(), TZ, 'd MMM yyyy HH:mm'));
}
