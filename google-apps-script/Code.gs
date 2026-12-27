/**
 * my_driivo — Google Apps Script Web App backend για συγχρονισμό με Google Sheets.
 *
 * Οδηγίες εγκατάστασης:
 * 1. Δημιουργήστε ένα νέο Google Sheet (π.χ. "my_driivo_db").
 * 2. Μεταβείτε στο Extensions -> Apps Script και επικολλήστε αυτό το αρχείο.
 * 3. Ρυθμίστε προαιρετικά το SECRET_TOKEN στο Project Settings -> Script Properties
 *    (κλειδί: SECRET_TOKEN, τιμή: ένα τυχαίο μυστικό string).
 * 4. Πατήστε Deploy -> New deployment -> Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Αντιγράψτε το Web App URL στις Ρυθμίσεις Συγχρονισμού της εφαρμογής my_driivo.
 */

var ALLOWED_TABLES = ['vehicles', 'fuelLogs', 'entries', 'reminders', 'catalogs'];

function getSecretToken_() {
  try {
    return PropertiesService.getScriptProperties().getProperty('SECRET_TOKEN') || '';
  } catch (err) {
    return '';
  }
}

function isAuthorized_(token) {
  var expected = getSecretToken_();
  if (!expected) return true;
  return String(token || '') === expected;
}

function jsonOutput_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getOrCreateSheet_(ss, name) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(['id', 'updatedAt', 'deletedAt', 'json']);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function readTable_(ss, tableName) {
  var sheet = getOrCreateSheet_(ss, tableName);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  var values = sheet.getRange(2, 1, lastRow - 1, 4).getValues();
  var items = [];
  for (var i = 0; i < values.length; i++) {
    var raw = values[i][3];
    if (!raw) continue;
    try {
      items.push(JSON.parse(raw));
    } catch (err) {
      // skip malformed row
    }
  }
  return items;
}

function upsertRows_(ss, tableName, changes) {
  var sheet = getOrCreateSheet_(ss, tableName);
  var lastRow = sheet.getLastRow();
  var indexById = {};
  var updatedAtById = {};

  if (lastRow >= 2) {
    var existing = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
    for (var i = 0; i < existing.length; i++) {
      var existingId = String(existing[i][0] || '');
      if (existingId) {
        indexById[existingId] = i + 2;
        updatedAtById[existingId] = String(existing[i][1] || '');
      }
    }
  }

  var toAppend = [];
  var applied = 0;

  for (var j = 0; j < changes.length; j++) {
    var change = changes[j];
    if (!change || !change.recordId || !change.payload) continue;
    var rec = change.payload;
    var id = String(change.recordId);
    var incomingUpdated = String(rec.updatedAt || '');
    var existingUpdated = updatedAtById[id] || '';

    // Last-write-wins based on ISO timestamp
    if (existingUpdated && incomingUpdated && incomingUpdated < existingUpdated) {
      continue;
    }

    var rowData = [id, incomingUpdated, rec.deletedAt || '', JSON.stringify(rec)];
    if (indexById[id]) {
      sheet.getRange(indexById[id], 1, 1, 4).setValues([rowData]);
    } else {
      toAppend.push(rowData);
      indexById[id] = -1;
    }
    updatedAtById[id] = incomingUpdated;
    applied++;
  }

  if (toAppend.length > 0) {
    var startRow = sheet.getLastRow() + 1;
    sheet.getRange(startRow, 1, toAppend.length, 4).setValues(toAppend);
  }

  return applied;
}

function doGet(e) {
  var params = (e && e.parameter) || {};
  if (!isAuthorized_(params.token)) {
    return jsonOutput_({ ok: false, error: 'Μη εξουσιοδοτημένο αίτημα (λάθος token).' });
  }

  var action = params.action || 'ping';
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  if (action === 'ping') {
    return jsonOutput_({
      ok: true,
      service: 'my_driivo_sheets_sync',
      sheetTitle: ss.getName(),
      serverTime: new Date().toISOString(),
    });
  }

  if (action === 'pull') {
    var data = {};
    for (var i = 0; i < ALLOWED_TABLES.length; i++) {
      var tbl = ALLOWED_TABLES[i];
      data[tbl] = readTable_(ss, tbl);
    }
    return jsonOutput_({
      ok: true,
      data: data,
      serverTime: new Date().toISOString(),
    });
  }

  return jsonOutput_({ ok: false, error: 'Άγνωστη ενέργεια: ' + action });
}

function doPost(e) {
  var body = {};
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return jsonOutput_({ ok: false, error: 'Μη έγκυρο JSON payload.' });
  }

  if (!isAuthorized_(body.token)) {
    return jsonOutput_({ ok: false, error: 'Μη εξουσιοδοτημένο αίτημα (λάθος token).' });
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    var action = body.action || 'push';

    if (action === 'push') {
      var changes = Array.isArray(body.changes) ? body.changes : [];
      var byTable = {};
      for (var i = 0; i < changes.length; i++) {
        var c = changes[i];
        if (!c || ALLOWED_TABLES.indexOf(c.table) === -1) continue;
        if (!byTable[c.table]) byTable[c.table] = [];
        byTable[c.table].push(c);
      }

      var appliedTotal = 0;
      Object.keys(byTable).forEach(function (tbl) {
        appliedTotal += upsertRows_(ss, tbl, byTable[tbl]);
      });

      return jsonOutput_({
        ok: true,
        applied: appliedTotal,
        serverTime: new Date().toISOString(),
      });
    }

    if (action === 'pull') {
      var data = {};
      for (var t = 0; t < ALLOWED_TABLES.length; t++) {
        var tableName = ALLOWED_TABLES[t];
        data[tableName] = readTable_(ss, tableName);
      }
      return jsonOutput_({
        ok: true,
        data: data,
        serverTime: new Date().toISOString(),
      });
    }

    return jsonOutput_({ ok: false, error: 'Άγνωστη ενέργεια: ' + action });
  } finally {
    lock.releaseLock();
  }
}
