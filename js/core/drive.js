// Copia su Google Drive: un solo file, salvato e caricato a mano.
// Permesso leggero drive.file: l'app vede solo i file che ha creato lei.
// Client OAuth di Antonio, lo stesso del Libro dei Canti (stesso sito).
const CLIENT_ID =
  '962052964842-8pgnjftdmnof77m9ipqmgill6oom6ta0.apps.googleusercontent.com';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const FILE_NAME = 'Tavolo Arcano — backup.json';
const GSI = 'https://accounts.google.com/gsi/client';

let script = null;
export function prepareDrive() {
  if (globalThis.google?.accounts?.oauth2) return Promise.resolve();
  script ??= new Promise((resolve, reject) => {
    const element = document.createElement('script');
    element.src = GSI;
    element.onload = resolve;
    element.onerror = () => {
      script = null; element.remove();
      reject(new Error('Google non raggiungibile'));
    };
    document.head.append(element);
  });
  return script;
}

// L'accesso dura circa un'ora e vive solo in memoria.
let token = null;
let expiresAt = 0;
export async function signIn() {
  if (token && Date.now() < expiresAt) return;
  // Se lo script è già pronto non si aspetta nulla: il tocco vale ancora.
  if (!globalThis.google?.accounts?.oauth2) await prepareDrive();
  await new Promise((resolve, reject) => {
    globalThis.google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPE,
      callback: (reply) => {
        if (reply.error) { reject(new Error(reply.error)); return; }
        token = reply.access_token;
        expiresAt = Date.now() + (Number(reply.expires_in || 3600) - 60) * 1000;
        resolve();
      },
      error_callback: (error) => reject(new Error(error?.type === 'popup_closed'
        ? 'finestra di accesso chiusa' : 'finestra di accesso bloccata')),
    }).requestAccessToken({ prompt: '' });
  });
}

async function api(path, options = {}) {
  const response = await fetch(`https://www.googleapis.com/${path}`, {
    ...options,
    cache: 'no-store',
    headers: { Authorization: `Bearer ${token}`, ...options.headers },
  });
  if (response.status === 401) { token = null; throw new Error('accesso scaduto, riprova'); }
  if (!response.ok) throw new Error(`Drive ${response.status}`);
  return response;
}

/** La copia più recente su Drive, o null. */
export async function findCopy() {
  const query = new URLSearchParams({
    q: `name = '${FILE_NAME}' and trashed = false`,
    orderBy: 'modifiedTime desc',
    fields: 'files(id,modifiedTime)',
  });
  const reply = await (await api(`drive/v3/files?${query}`)).json();
  return reply.files?.[0] ?? null;
}

export async function downloadCopy(id) {
  return (await api(`drive/v3/files/${id}?alt=media`)).text();
}

export async function uploadCopy(id, text) {
  const boundary = 'tavolo-arcano';
  const meta = id ? {} : { name: FILE_NAME, mimeType: 'application/json' };
  const body = `--${boundary}\r\nContent-Type: application/json\r\n\r\n`
    + `${JSON.stringify(meta)}\r\n--${boundary}\r\n`
    + `Content-Type: application/json\r\n\r\n${text}\r\n--${boundary}--`;
  const response = await api(
    `upload/drive/v3/files${id ? `/${id}` : ''}?uploadType=multipart&fields=id,modifiedTime`, {
      method: id ? 'PATCH' : 'POST',
      body,
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    });
  return response.json();
}
