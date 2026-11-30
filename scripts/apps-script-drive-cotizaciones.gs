/**
 * Constructora Cuatropuntas SpA — Google Apps Script Web App (Spec 039)
 * Carpeta destino raíz ("Cotizaciones"): 1yb21KAlHA87-QzmjEAeb5-Yq3T__fgrn
 *
 * INSTRUCCIONES DE DESPLIEGUE (1 sola vez en script.google.com con cuenta creacion.activa@gmail.com):
 * 1. Crea un proyecto nuevo en https://script.google.com y pega todo este contenido en Código.gs.
 * 2. En Configuración del proyecto -> Propiedades de la secuencia de comandos, agrega:
 *      - DRIVE_WEBHOOK_SECRET : <mismo valor secreto configurado en Vercel DRIVE_APPS_SCRIPT_SECRET>
 *      - COTIZACIONES_PARENT_ID : 1yb21KAlHA87-QzmjEAeb5-Yq3T__fgrn (opcional, ya viene por defecto)
 * 3. Haz clic en "Implementar" -> "Nueva implementación" -> Tipo: "Aplicación web":
 *      - Ejecutar como: "Yo (creacion.activa@gmail.com)"
 *      - Quién tiene acceso: "Cualquier persona"
 * 4. Autoriza los permisos de Google Drive, copia la URL /exec y guárdala en Vercel como DRIVE_APPS_SCRIPT_URL.
 */

var DEFAULT_PARENT_FOLDER_ID = '1yb21KAlHA87-QzmjEAeb5-Yq3T__fgrn';
var MAX_SINGLE_FILE_BYTES = 10 * 1024 * 1024; // 10 MB binarios (~13,3 MB Base64)
var MAX_BATCH_FILES = 10;
var MAX_BATCH_BYTES = 50 * 1024 * 1024; // 50 MB acumulados
var MAX_BASE64_CHARS = Math.ceil((MAX_SINGLE_FILE_BYTES * 4) / 3) + 256;
var TICKET_TTL_SECONDS = 600; // 10 minutos
var IDEMPOTENCY_TTL_SECONDS = 120;

var EXT_TO_MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
  '.dwg': 'application/acad',
  '.dxf': 'application/dxf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.zip': 'application/zip'
};

/**
 * Helper manual opcional para inicializar propiedades desde el editor de Apps Script.
 */
function setupProperties() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('COTIZACIONES_PARENT_ID')) {
    props.setProperty('COTIZACIONES_PARENT_ID', DEFAULT_PARENT_FOLDER_ID);
  }
  if (!props.getProperty('DRIVE_WEBHOOK_SECRET')) {
    throw new Error('Configura manualmente DRIVE_WEBHOOK_SECRET en Propiedades del script antes de publicar.');
  }
  return {
    parentId: props.getProperty('COTIZACIONES_PARENT_ID'),
    hasSecret: Boolean(props.getProperty('DRIVE_WEBHOOK_SECRET'))
  };
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return jsonResponse_({
    ok: true,
    service: 'cuatropuntas-drive-cotizaciones',
    version: 'spec-039'
  });
}

function constantTimeEqual_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (!a || a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= (a.charCodeAt(i) ^ b.charCodeAt(i));
  }
  return diff === 0;
}

function getRequiredSecret_() {
  var secret = PropertiesService.getScriptProperties().getProperty('DRIVE_WEBHOOK_SECRET');
  if (!secret || !String(secret).trim()) {
    throw new Error('DRIVE_WEBHOOK_SECRET_NOT_CONFIGURED');
  }
  return String(secret).trim();
}

function getParentFolder_(overrideId) {
  var props = PropertiesService.getScriptProperties();
  var parentId = (overrideId && String(overrideId).trim()) ||
    props.getProperty('COTIZACIONES_PARENT_ID') ||
    DEFAULT_PARENT_FOLDER_ID;
  return DriveApp.getFolderById(parentId);
}

function sanitizeName_(raw, fallback, maxLen) {
  var clean = String(raw || '')
    .replace(/[\x00-\x1F\x7F/\\:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) clean = fallback || 'Archivo';
  return clean.slice(0, maxLen || 120).trim();
}

function extractExtension_(fileName) {
  var idx = String(fileName || '').lastIndexOf('.');
  if (idx < 0) return '';
  return String(fileName).slice(idx).toLowerCase();
}

function deduplicateFileName_(folder, desiredName) {
  var safeName = sanitizeName_(desiredName, 'archivo.bin', 140);
  var existing = folder.getFilesByName(safeName);
  if (!existing.hasNext()) {
    return safeName;
  }

  var dotIdx = safeName.lastIndexOf('.');
  var stem = dotIdx > 0 ? safeName.slice(0, dotIdx) : safeName;
  var ext = dotIdx > 0 ? safeName.slice(dotIdx) : '';

  for (var i = 1; i <= 50; i++) {
    var candidate = stem + ' (' + i + ')' + ext;
    if (!folder.getFilesByName(candidate).hasNext()) {
      return candidate;
    }
  }
  return stem + ' (' + Date.now() + ')' + ext;
}

function handleInitFolderAndPdf_(payload) {
  var expectedSecret = getRequiredSecret_();
  if (!constantTimeEqual_(expectedSecret, String(payload.secret || ''))) {
    return { ok: false, error: 'UNAUTHORIZED' };
  }

  var cache = CacheService.getScriptCache();
  var idemKey = payload.idempotencyKey ? 'idem_' + String(payload.idempotencyKey).replace(/[^a-zA-Z0-9_-]/g, '') : '';
  if (idemKey) {
    var cachedResp = cache.get(idemKey);
    if (cachedResp) {
      return JSON.parse(cachedResp);
    }
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    if (idemKey) {
      var cachedAfterLock = cache.get(idemKey);
      if (cachedAfterLock) {
        return JSON.parse(cachedAfterLock);
      }
    }

    var parentFolder = getParentFolder_(payload.parentFolderId);
    var folderName = sanitizeName_(payload.folderName, 'Cotizacion Lead - RM', 140);
    var subFolder = parentFolder.createFolder(folderName);
    var folderId = subFolder.getId();
    var folderUrl = subFolder.getUrl();

    var pdfFileId = null;
    var pdfFileUrl = null;
    if (payload.base64Data) {
      var b64 = String(payload.base64Data);
      if (b64.length > MAX_BASE64_CHARS) {
        return { ok: false, error: 'PDF_TOO_LARGE' };
      }
      var pdfBytes = Utilities.base64Decode(b64);
      var pdfName = deduplicateFileName_(subFolder, payload.fileName || 'Cotizacion_Cuatropuntas.pdf');
      var pdfBlob = Utilities.newBlob(pdfBytes, MimeType.PDF, pdfName);
      var pdfFile = subFolder.createFile(pdfBlob);
      pdfFileId = pdfFile.getId();
      pdfFileUrl = pdfFile.getUrl();
    }

    if (payload.expectsUploads && payload.uploadTicket) {
      var cleanTicket = String(payload.uploadTicket).replace(/[^a-fA-F0-9_-]/g, '');
      if (cleanTicket.length >= 16) {
        var ticketSession = {
          folderId: folderId,
          maxFiles: Number(payload.maxFiles) > 0 ? Math.min(Number(payload.maxFiles), MAX_BATCH_FILES) : MAX_BATCH_FILES,
          maxBytes: Number(payload.maxBytes) > 0 ? Math.min(Number(payload.maxBytes), MAX_BATCH_BYTES) : MAX_BATCH_BYTES,
          usedFiles: 0,
          usedBytes: 0
        };
        cache.put('ticket_' + cleanTicket, JSON.stringify(ticketSession), TICKET_TTL_SECONDS);
      }
    }

    var result = {
      ok: true,
      folderId: folderId,
      folderUrl: folderUrl,
      fileId: pdfFileId,
      fileUrl: pdfFileUrl
    };

    if (idemKey) {
      cache.put(idemKey, JSON.stringify(result), IDEMPOTENCY_TTL_SECONDS);
    }

    return result;
  } finally {
    lock.releaseLock();
  }
}

function handleUploadFile_(payload) {
  var cleanTicket = String(payload.uploadTicket || '').replace(/[^a-fA-F0-9_-]/g, '');
  var folderId = String(payload.folderId || '').trim();
  if (!cleanTicket || !folderId) {
    return { ok: false, error: 'MISSING_TICKET_OR_FOLDER' };
  }

  var rawFileName = sanitizeName_(payload.fileName, 'adjunto', 140);
  var ext = extractExtension_(rawFileName);
  var safeMime = EXT_TO_MIME[ext];
  if (!safeMime) {
    return { ok: false, error: 'UNSUPPORTED_EXTENSION' };
  }

  var b64 = String(payload.base64Data || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (!b64 || b64.length > MAX_BASE64_CHARS) {
    return { ok: false, error: 'FILE_TOO_LARGE_OR_EMPTY' };
  }

  var bytes = Utilities.base64Decode(b64);
  if (!bytes || bytes.length <= 0 || bytes.length > MAX_SINGLE_FILE_BYTES) {
    return { ok: false, error: 'INVALID_DECODED_SIZE' };
  }

  var cache = CacheService.getScriptCache();
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    var rawSession = cache.get('ticket_' + cleanTicket);
    if (!rawSession) {
      return { ok: false, error: 'INVALID_OR_EXPIRED_TICKET' };
    }
    var session = JSON.parse(rawSession);
    if (!session || session.folderId !== folderId) {
      return { ok: false, error: 'TICKET_FOLDER_MISMATCH' };
    }
    if ((session.usedFiles + 1) > session.maxFiles) {
      return { ok: false, error: 'MAX_FILES_EXCEEDED' };
    }
    if ((session.usedBytes + bytes.length) > session.maxBytes) {
      return { ok: false, error: 'MAX_BATCH_BYTES_EXCEEDED' };
    }

    var targetFolder = DriveApp.getFolderById(folderId);
    var savedFileName = deduplicateFileName_(targetFolder, rawFileName);
    var blob = Utilities.newBlob(bytes, safeMime, savedFileName);
    var created = targetFolder.createFile(blob);

    session.usedFiles += 1;
    session.usedBytes += bytes.length;
    cache.put('ticket_' + cleanTicket, JSON.stringify(session), TICKET_TTL_SECONDS);

    return {
      ok: true,
      fileId: created.getId(),
      fileName: savedFileName,
      mimeType: safeMime,
      size: bytes.length
    };
  } finally {
    lock.releaseLock();
  }
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse_({ ok: false, error: 'EMPTY_BODY' });
    }
    var payload = JSON.parse(e.postData.contents);
    if (!payload || typeof payload !== 'object') {
      return jsonResponse_({ ok: false, error: 'INVALID_JSON' });
    }

    var action = String(payload.action || '').trim();
    if (action === 'init_folder_and_pdf' || action === 'init_folder') {
      return jsonResponse_(handleInitFolderAndPdf_(payload));
    }
    if (action === 'upload_file') {
      return jsonResponse_(handleUploadFile_(payload));
    }
    return jsonResponse_({ ok: false, error: 'UNKNOWN_ACTION' });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: 'INTERNAL_SCRIPT_ERROR',
      detail: String(err && err.message ? err.message : err)
    });
  }
}
