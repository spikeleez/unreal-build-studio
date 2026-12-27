// Google Drive v3 as the app uses it, in memory, for www.googleapis.com and oauth2.googleapis.com.
const https = require("https"); const fs = require("fs"); const { generateKeyPairSync } = require("crypto");
const FOLDER = "application/vnd.google-apps.folder";
function createDrive({ tls, port = 443 }) {
  const files = new Map(); const sessions = new Map(); const log = []; let n = 0; const flags = { offline: false, rejectUploads: false };
  const now = () => new Date().toISOString();
  const add = (f) => { const id = f.id || `f${++n}`; const file = { mimeType: "application/octet-stream", parents: ["root"], properties: {}, trashed: false, createdTime: now(), modifiedTime: now(), webViewLink: `https://drive.google.com/file/${id}`, ...f, id }; files.set(id, file); return file; };
  const matches = (f, q) => { const parents = [...q.matchAll(/'([^']+)' in parents/g)].map((m) => m[1]); const name = q.match(/name = '([^']*)'/); if (parents.length && !parents.some((p) => f.parents.includes(p))) return false; if (name && f.name !== name[1]) return false; if (/mimeType = /.test(q) && f.mimeType !== FOLDER) return false; return !f.trashed; };
  const view = ({ content, ...f }) => ({ ...f, size: content ? String(content.length) : f.size });
  const server = https.createServer(tls, (req, res) => {
    if (flags.offline) return req.socket.destroy();
    const chunks = []; req.on("data", (c) => chunks.push(c)); req.on("end", () => {
      const url = new URL(req.url, "https://www.googleapis.com"); const body = Buffer.concat(chunks); const path = url.pathname; const send = (code, value, headers = {}) => { res.writeHead(code, { "content-type": "application/json", ...headers }); res.end(value === undefined ? "" : JSON.stringify(value)); };
      const json = () => { try { return JSON.parse(body.toString() || "{}"); } catch { return {}; } }; log.push(`${req.method} ${path}${url.searchParams.get("q") ? " " + url.searchParams.get("q") : ""}`);
      if (path === "/token") return send(200, { access_token: "fake-token", expires_in: 3600, token_type: "Bearer" });
      if (path === "/drive/v3/about") return send(200, { user: { emailAddress: "builds@fake.iam" }, storageQuota: { limit: "100000000000", usage: "1000" } });
      if (path === "/drive/v3/drives") return send(200, { drives: [] });
      if (path.startsWith("/session/")) { const s = sessions.get(path.slice(9)); s.data.push(body); const total = Number(req.headers["content-range"]?.split("/")[1] || 0); const size = s.data.reduce((a, b) => a + b.length, 0); if (size < total) return send(308); const content = Buffer.concat(s.data); if (s.replaces) { Object.assign(files.get(s.replaces), { content, modifiedTime: now() }); return send(200, view(files.get(s.replaces))); } return send(200, view(add({ ...s.meta, content }))); }
      const upload = path.match(/^\/upload\/drive\/v3\/files(?:\/(.+))?$/); if (upload) { if (flags.rejectUploads) return send(403, { error: { message: "storageQuotaExceeded" } }); const id = `s${++n}`; sessions.set(id, { meta: json(), data: [], replaces: upload[1] }); return send(200, undefined, { location: `https://www.googleapis.com/session/${id}` }); }
      if (path === "/drive/v3/files" && req.method === "GET") return send(200, { files: [...files.values()].filter((f) => matches(f, url.searchParams.get("q") || "")).map(view) });
      if (path === "/drive/v3/files" && req.method === "POST") return send(200, view(add(json())));
      const one = path.match(/^\/drive\/v3\/files\/([^/]+)(\/permissions)?$/); const f = one && files.get(one[1]);
      if (one?.[1] === "root") return send(200, { id: "root", name: "Meu Drive" }); if (!f) return send(404, { error: { message: "File not found" } }); if (one[2]) return send(200, { id: "anyone" });
      if (req.method === "PATCH") { const p = json(); Object.assign(f, p, { properties: { ...f.properties, ...(p.properties || {}) }, modifiedTime: now() }); return send(200, view(f)); }
      if (url.searchParams.get("alt") === "media") { const m = (req.headers.range || "").match(/bytes=(\d+)-(\d+)/); const [a, b] = m ? [Number(m[1]), Math.min(Number(m[2]), f.content.length - 1)] : [0, f.content.length - 1]; const part = f.content.subarray(a, b + 1); res.writeHead(m ? 206 : 200, { "content-length": part.length, "content-range": `bytes ${a}-${b}/${f.content.length}` }); return res.end(part); }
      return send(200, view(f));
    });
  });
  const key = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } }).privateKey;
  const serviceAccount = JSON.stringify({ type: "service_account", client_email: "builds@fake.iam", private_key: key, token_uri: "https://oauth2.googleapis.com/token" });
  return { FOLDER, add, files, flags, log, serviceAccount, list: () => [...files.values()].filter((f) => !f.trashed), start: () => new Promise((r) => server.listen(port, "127.0.0.1", r)), stop: () => { server.closeAllConnections(); server.close(); } };
}
module.exports = { createDrive };
if (require.main === module) { const d = createDrive({ tls: { key: fs.readFileSync(process.argv[2]), cert: fs.readFileSync(process.argv[3]) }, port: 8443 }); d.start().then(() => console.log("up")); }
