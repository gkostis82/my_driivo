/**
 * my_driivo — Google Apps Script Web App backend για συγχρονισμό με Google Sheets (Φάση 2).
 *
 * Υποστηρίζει όλους τους πίνακες:
 * - vehicles (οχήματα)
 * - fuelLogs (ανεφοδιασμοί)
 * - entries (δαπάνες, επισκευές, έσοδα, διαδρομές, καταγραφές χιλιομετρητή, λίστες ελέγχου)
 * - reminders (υπενθυμίσεις)
 * - catalogs (κατάλογοι καυσίμων, βενζινάδικων, κατηγοριών, συνεργείων, μεθόδων πληρωμής)
 *
 * Κάθε φύλλο περιέχει ευανάγνωστες στήλες + τη στήλη `json` για 100% πιστό συγχρονισμό.
 * Είναι πλήρως συμβατό με υπάρχοντα φύλλα 4 στηλών από τη Φάση 1 (τα αναβαθμίζει αυτόματα).
 *
 * Οδηγίες εγκατάστασης / αναβάθμισης:
 * 1. Ανοίξτε το Google Sheet σας -> Extensions -> Apps Script.
 * 2. Αντικαταστήστε όλο το περιεχόμενο με αυτό το αρχείο και πατήστε Save.
 * 3. Για νέα εγκατάσταση: Deploy -> New deployment -> Web app (Execute as: Me, Who has access: Anyone).
 *    Για αναβάθμιση από Φάση 1: Deploy -> Manage deployments -> Edit -> New version -> Deploy.
 */

var ALLOWED_TABLES = ['vehicles', 'fuelLogs', 'entries', 'reminders', 'catalogs'];

var TABLE_HEADERS = {
  vehicles: [
    'id',
    'name',
    'brand',
    'model',
    'year',
    'plate',
    'currentOdometerKm',
    'updatedAt',
    'deletedAt',
    'json',
  ],
  fuelLogs: [
    'id',
    'vehicleId',
    'dateTime',
    'odometerKm',
    'fuelTypeId',
    'pricePerLiter',
    'liters',
    'totalCost',
    'isFullTank',
    'stationId',
    'paymentMethodId',
    'driver',
    'notes',
    'updatedAt',
    'deletedAt',
    'json',
  ],
  entries: [
    'id',
    'type',
    'vehicleId',
    'dateTime',
    'odometerKm',
    'amount',
    'categoryId',
    'vendorId',
    'paymentMethodId',
    'driver',
    'notes',
    'updatedAt',
    'deletedAt',
    'json',
  ],
  reminders: [
    'id',
    'vehicleId',
    'title',
    'dueDate',
    'dueOdometerKm',
    'isCompleted',
    'notes',
    'updatedAt',
    'deletedAt',
    'json',
  ],
  catalogs: [
    'id',
    'kind',
    'name',
    'color',
    'isActive',
    'sortOrder',
    'updatedAt',
    'deletedAt',
    'json',
  ],
};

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

function formatRecordRow_(tableName, rec) {
  var headers = TABLE_HEADERS[tableName] || ['id', 'updatedAt', 'deletedAt', 'json'];
  var row = [];
  for (var i = 0; i < headers.length; i++) {
    var col = headers[i];
    if (col === 'json') {
      row.push(JSON.stringify(rec));
    } else if (col === 'deletedAt') {
      row.push(rec.deletedAt || '');
    } else if (col === 'updatedAt') {
      row.push(rec.updatedAt || '');
    } else if (rec[col] === undefined || rec[col] === null) {
      row.push('');
    } else {
      row.push(rec[col]);
    }
  }
  return row;
}

function headersMatch_(currentHeaders, targetHeaders) {
  if (currentHeaders.length !== targetHeaders.length) return false;
  for (var i = 0; i < targetHeaders.length; i++) {
    if (String(currentHeaders[i] || '').trim() !== targetHeaders[i]) return false;
  }
  return true;
}

/**
 * Returns the sheet for `tableName`, creating it or upgrading legacy 4-column Phase 1
 * sheets to the readable Phase 2 schema without losing any existing rows.
 */
function getOrCreateSheet_(ss, tableName) {
  var targetHeaders = TABLE_HEADERS[tableName] || ['id', 'updatedAt', 'deletedAt', 'json'];
  var sheet = ss.getSheetByName(tableName);

  if (!sheet) {
    sheet = ss.insertSheet(tableName);
    sheet.getRange(1, 1, 1, targetHeaders.length).setValues([targetHeaders]);
    sheet.setFrozenRows(1);
    return sheet;
  }

  var lastCol = Math.max(1, sheet.getLastColumn());
  var currentHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];

  if (!headersMatch_(currentHeaders, targetHeaders)) {
    var jsonColIdx = -1;
    for (var c = 0; c < currentHeaders.length; c++) {
      if (String(currentHeaders[c] || '').trim() === 'json') {
        jsonColIdx = c;
        break;
      }
    }

    var lastRow = sheet.getLastRow();
    var migratedRows = [];

    if (lastRow >= 2 && jsonColIdx >= 0) {
      var existingValues = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
      for (var r = 0; r < existingValues.length; r++) {
        var raw = existingValues[r][jsonColIdx];
        if (!raw) continue;
        try {
          var parsed = JSON.parse(String(raw));
          if (parsed && parsed.id) {
            migratedRows.push(formatRecordRow_(tableName, parsed));
          }
        } catch (err) {
          // skip malformed legacy row
        }
      }
    }

    sheet.clearContents();
    sheet.getRange(1, 1, 1, targetHeaders.length).setValues([targetHeaders]);
    sheet.setFrozenRows(1);
    if (migratedRows.length > 0) {
      sheet.getRange(2, 1, migratedRows.length, targetHeaders.length).setValues(migratedRows);
    }
  }

  return sheet;
}

function readTable_(ss, tableName) {
  var sheet = getOrCreateSheet_(ss, tableName);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  var headers = TABLE_HEADERS[tableName] || ['id', 'updatedAt', 'deletedAt', 'json'];
  var jsonCol = headers.indexOf('json') + 1;
  if (jsonCol < 1) return [];

  var values = sheet.getRange(2, jsonCol, lastRow - 1, 1).getValues();
  var items = [];
  for (var i = 0; i < values.length; i++) {
    var raw = values[i][0];
    if (!raw) continue;
    try {
      items.push(JSON.parse(String(raw)));
    } catch (err) {
      // skip malformed row
    }
  }
  return items;
}

function upsertRows_(ss, tableName, changes) {
  var sheet = getOrCreateSheet_(ss, tableName);
  var headers = TABLE_HEADERS[tableName] || ['id', 'updatedAt', 'deletedAt', 'json'];
  var colCount = headers.length;
  var updatedAtColIdx = headers.indexOf('updatedAt');

  // Deduplicate incoming changes in the same batch by recordId (keep newest updatedAt)
  var dedupedById = {};
  var orderedIds = [];
  for (var c = 0; c < changes.length; c++) {
    var ch = changes[c];
    if (!ch || !ch.recordId || !ch.payload) continue;
    var cid = String(ch.recordId);
    var incomingTs = String(ch.payload.updatedAt || '');
    if (!dedupedById[cid]) {
      orderedIds.push(cid);
      dedupedById[cid] = ch;
    } else {
      var prevTs = String(dedupedById[cid].payload.updatedAt || '');
      if (!prevTs || !incomingTs || incomingTs >= prevTs) {
        dedupedById[cid] = ch;
      }
    }
  }

  var lastRow = sheet.getLastRow();
  var indexById = {};
  var updatedAtById = {};
  var existingMatrix = [];

  if (lastRow >= 2) {
    existingMatrix = sheet.getRange(2, 1, lastRow - 1, colCount).getValues();
    for (var i = 0; i < existingMatrix.length; i++) {
      var existingId = String(existingMatrix[i][0] || '');
      if (existingId) {
        indexById[existingId] = i; // 0-based index in existingMatrix
        updatedAtById[existingId] =
          updatedAtColIdx >= 0 ? String(existingMatrix[i][updatedAtColIdx] || '') : '';
      }
    }
  }

  var toAppend = [];
  var updatedAnyExisting = false;
  var applied = 0;

  for (var j = 0; j < orderedIds.length; j++) {
    var id = orderedIds[j];
    var change = dedupedById[id];
    var rec = change.payload;
    var incomingUpdated = String(rec.updatedAt || '');
    var existingUpdated = updatedAtById[id] || '';

    // Last-write-wins based on ISO timestamp
    if (existingUpdated && incomingUpdated && incomingUpdated < existingUpdated) {
      continue;
    }

    var rowData = formatRecordRow_(tableName, rec);
    if (indexById[id] !== undefined) {
      existingMatrix[indexById[id]] = rowData;
      updatedAnyExisting = true;
    } else {
      toAppend.push(rowData);
    }
    updatedAtById[id] = incomingUpdated;
    applied++;
  }

  // Batch write existing matrix back if any existing row changed
  if (updatedAnyExisting && existingMatrix.length > 0) {
    sheet.getRange(2, 1, existingMatrix.length, colCount).setValues(existingMatrix);
  }

  if (toAppend.length > 0) {
    var startRow = sheet.getLastRow() + 1;
    sheet.getRange(startRow, 1, toAppend.length, colCount).setValues(toAppend);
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
      version: 2,
      tables: ALLOWED_TABLES,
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
  lock.waitLock(25000);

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
