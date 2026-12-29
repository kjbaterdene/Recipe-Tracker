// Saves straight from the browser to the user's own Drive. Nothing goes through the Worker.
// The drive.file permission only covers files this app creates; it can't see anything else in Drive.
import { GOOGLE_CLIENT_ID } from "./config.js";

const SCOPE = "https://www.googleapis.com/auth/drive.file";
let loading, token = "", expires = 0;

export const driveReady = () => Boolean(GOOGLE_CLIENT_ID);

// Loaded ahead of the click, because browsers block a sign-in popup that opens after a delay.
export function loadDrive() {
  if (!driveReady()) return;
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.onload = resolve;
    s.onerror = () => { loading = undefined; reject(new Error("Couldn't load Google sign-in. Check your connection or ad blocker.")); };
    document.head.append(s);
  });
  loading.catch(() => {});
  return loading;
}

async function getToken() {
  if (token && Date.now() < expires) return token;
  await loadDrive();
  return new Promise((resolve, reject) => {
    google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: SCOPE,
      callback: r => {
        if (r.error || !google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return reject(new Error("Google Drive permission wasn't given, so nothing was saved."));
        token = r.access_token;
        expires = Date.now() + (r.expires_in - 60) * 1000;
        resolve(token);
      },
      error_callback: () => reject(new Error("Google sign-in was closed or blocked, so nothing was saved.")),
    }).requestAccessToken();
  });
}

export async function saveToDrive(name, markdown) {
  const auth = await getToken();
  const body = new FormData();
  body.append("metadata", new Blob([JSON.stringify({ name, mimeType: "text/markdown" })], { type: "application/json" }));
  body.append("file", new Blob([markdown], { type: "text/markdown" }));
  const res = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=name,webViewLink", {
    method: "POST", headers: { authorization: `Bearer ${auth}` }, body,
  });
  if (res.status === 401) token = "";
  if (!res.ok) throw new Error("Google Drive didn't accept the file. Try again.");
  return res.json();
}
