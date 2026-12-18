import { clearToken, getValidToken } from '../auth/google';
import { AuthRequiredError, DriveError } from '../lib/errors';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
export const DATA_FILE_NAME = 'expense-tracker-data.json';

async function driveFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const tok = getValidToken();
  if (!tok) throw new AuthRequiredError();
  const res = await fetch(url, {
    ...init,
    cache: 'no-store',
    headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${tok.accessToken}` },
  });
  if (res.status === 401) {
    clearToken();
    throw new AuthRequiredError();
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new DriveError(res.status, `Google Drive error ${res.status}: ${text.slice(0, 200)}`);
  }
  return res;
}

/** Finds our JSON file in the hidden appDataFolder. Returns its id, or null. */
export async function findDataFile(): Promise<string | null> {
  const params = new URLSearchParams({
    spaces: 'appDataFolder',
    q: `name='${DATA_FILE_NAME}' and trashed=false`,
    fields: 'files(id,modifiedTime)',
    orderBy: 'modifiedTime desc',
    pageSize: '10',
  });
  const res = await driveFetch(`${API}/files?${params}`);
  const data = (await res.json()) as { files?: { id: string }[] };
  return data.files?.[0]?.id ?? null;
}

export async function createDataFile(content: unknown): Promise<string> {
  const boundary = 'et-' + Math.random().toString(36).slice(2);
  const metadata = { name: DATA_FILE_NAME, parents: ['appDataFolder'], mimeType: 'application/json' };
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(content)}\r\n` +
    `--${boundary}--`;
  const res = await driveFetch(`${UPLOAD}/files?uploadType=multipart&fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  return ((await res.json()) as { id: string }).id;
}

export async function readDataFile(fileId: string): Promise<unknown> {
  const res = await driveFetch(`${API}/files/${encodeURIComponent(fileId)}?alt=media`);
  return res.json();
}

export async function updateDataFile(fileId: string, content: unknown): Promise<void> {
  await driveFetch(`${UPLOAD}/files/${encodeURIComponent(fileId)}?uploadType=media`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(content),
  });
}
