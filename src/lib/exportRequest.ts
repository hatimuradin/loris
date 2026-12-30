import type { KeyValue, RequestFile } from "../types";

export type ExportFormat = "curl" | "httpie" | "wget";
export type ExportLanguage = "shell" | "javascript" | "python";

export type ResolvedRequest = {
  method: string;
  url: string;
  headers: KeyValue[];
  query: KeyValue[];
  body: { type: string; content: string };
};

function enabledPairs(rows: KeyValue[]) {
  return rows.filter((r) => r.enabled && r.key.trim());
}

function buildUrl(base: string, query: KeyValue[]): string {
  const pairs = enabledPairs(query);
  if (pairs.length === 0) return base;
  const usp = new URLSearchParams();
  for (const p of pairs) usp.append(p.key, p.value);
  const q = usp.toString();
  if (!q) return base;
  return base.includes("?") ? `${base}&${q}` : `${base}?${q}`;
}

function shellQuote(s: string): string {
  if (/^[a-zA-Z0-9_./:=,@%+-]+$/.test(s)) return s;
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

function jsString(s: string): string {
  return JSON.stringify(s);
}

function pyString(s: string): string {
  return JSON.stringify(s);
}

function bodyForShell(req: ResolvedRequest): { dataFlag: string; data: string } | null {
  if (!req.body.type || req.body.type === "none" || !req.body.content.trim()) {
    return null;
  }
  return { dataFlag: "-d", data: req.body.content };
}

export function exportRequest(
  req: ResolvedRequest,
  format: ExportFormat,
  language: ExportLanguage,
): string {
  if (language === "javascript") {
    return exportFetch(req);
  }
  if (language === "python") {
    return exportRequests(req);
  }
  switch (format) {
    case "httpie":
      return exportHttpie(req);
    case "wget":
      return exportWget(req);
    case "curl":
    default:
      return exportCurl(req);
  }
}

function exportCurl(req: ResolvedRequest): string {
  const url = buildUrl(req.url, req.query);
  const parts = [`curl -X ${req.method.toUpperCase()} ${shellQuote(url)}`];
  for (const h of enabledPairs(req.headers)) {
    parts.push(`  -H ${shellQuote(`${h.key}: ${h.value}`)}`);
  }
  const body = bodyForShell(req);
  if (body) {
    if (req.body.type === "json") {
      parts.push(`  -H ${shellQuote("Content-Type: application/json")}`);
    }
    parts.push(`  --data-raw ${shellQuote(body.data)}`);
  }
  return parts.join(" \\\n");
}

function exportHttpie(req: ResolvedRequest): string {
  const url = buildUrl(req.url, req.query);
  const parts = [`http ${req.method.toUpperCase()} ${shellQuote(url)}`];
  for (const h of enabledPairs(req.headers)) {
    parts.push(`  ${shellQuote(`${h.key}:${h.value}`)}`);
  }
  if (req.body.type && req.body.type !== "none" && req.body.content.trim()) {
    if (req.body.type === "json") {
      parts.push(`  ${shellQuote(req.body.content)}`);
    } else if (req.body.type === "form") {
      for (const line of req.body.content.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const eq = trimmed.indexOf("=");
        if (eq === -1) continue;
        parts.push(
          `  ${shellQuote(`${trimmed.slice(0, eq)}=${trimmed.slice(eq + 1)}`)}`,
        );
      }
    } else {
      parts.push(`  ${shellQuote(req.body.content)}`);
    }
  }
  return parts.join(" \\\n");
}

function exportWget(req: ResolvedRequest): string {
  const url = buildUrl(req.url, req.query);
  const parts = [`wget --method=${req.method.toUpperCase()} ${shellQuote(url)}`];
  for (const h of enabledPairs(req.headers)) {
    parts.push(`  --header=${shellQuote(`${h.key}: ${h.value}`)}`);
  }
  if (req.body.type && req.body.type !== "none" && req.body.content.trim()) {
    parts.push(`  --body-data=${shellQuote(req.body.content)}`);
  }
  parts.push("  -O -");
  return parts.join(" \\\n");
}

function exportFetch(req: ResolvedRequest): string {
  const url = buildUrl(req.url, req.query);
  const headers: Record<string, string> = {};
  for (const h of enabledPairs(req.headers)) {
    headers[h.key] = h.value;
  }
  const hasBody =
    req.body.type && req.body.type !== "none" && req.body.content.trim();
  if (hasBody && req.body.type === "json" && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const lines = [
    `const response = await fetch(${jsString(url)}, {`,
    `  method: ${jsString(req.method.toUpperCase())},`,
  ];
  if (Object.keys(headers).length) {
    lines.push(`  headers: ${JSON.stringify(headers, null, 2).replace(/\n/g, "\n  ")},`);
  }
  if (hasBody) {
    lines.push(`  body: ${jsString(req.body.content)},`);
  }
  lines.push(`});`);
  lines.push(``);
  lines.push(`const data = await response.text();`);
  lines.push(`console.log(response.status, data);`);
  return lines.join("\n");
}

function exportRequests(req: ResolvedRequest): string {
  const url = buildUrl(req.url, req.query);
  const headers: Record<string, string> = {};
  for (const h of enabledPairs(req.headers)) {
    headers[h.key] = h.value;
  }
  const hasBody =
    req.body.type && req.body.type !== "none" && req.body.content.trim();
  if (hasBody && req.body.type === "json" && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const lines = [
    `import requests`,
    ``,
    `url = ${pyString(url)}`,
    `headers = ${JSON.stringify(headers, null, 4)}`,
  ];
  if (hasBody) {
    if (req.body.type === "json") {
      lines.push(`body = ${req.body.content.trim() || "{}"}`);
      lines.push(``);
      lines.push(
        `response = requests.request(${pyString(req.method.toUpperCase())}, url, headers=headers, json=body)`,
      );
    } else {
      lines.push(`data = ${pyString(req.body.content)}`);
      lines.push(``);
      lines.push(
        `response = requests.request(${pyString(req.method.toUpperCase())}, url, headers=headers, data=data)`,
      );
    }
  } else {
    lines.push(``);
    lines.push(
      `response = requests.request(${pyString(req.method.toUpperCase())}, url, headers=headers)`,
    );
  }
  lines.push(`print(response.status_code)`);
  lines.push(`print(response.text)`);
  return lines.join("\n");
}

export function fromDraft(draft: RequestFile): ResolvedRequest {
  return {
    method: draft.method,
    url: draft.url,
    headers: draft.headers,
    query: draft.query,
    body: { ...draft.body },
  };
}
