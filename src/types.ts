export type KeyValue = {
  key: string;
  value: string;
  enabled: boolean;
};

export type RequestBody = {
  type: string;
  content: string;
};

export type RequestAuth = {
  mode: "inherit" | "none" | "bearer" | "basic" | "apikey" | string;
  token?: string | null;
  username?: string | null;
  password?: string | null;
  key?: string | null;
  value?: string | null;
  placement?: "header" | "query" | string | null;
};

export type RequestFile = {
  name: string;
  method: string;
  url: string;
  headers: KeyValue[];
  query: KeyValue[];
  body: RequestBody;
  auth: RequestAuth;
};

export type EnvVarView = {
  kind: "plain" | "secret" | string;
  value?: string | null;
  secretRef?: string | null;
};

export type EnvironmentSummary = {
  name: string;
  path: string;
  vars: Record<string, EnvVarView>;
};

export type CollectionNode = {
  name: string;
  path: string;
  kind: "folder" | "request" | string;
  request?: RequestFile | null;
  auth?: RequestAuth | null;
  children: CollectionNode[];
};

export type ProjectMeta = {
  name: string;
  version: string;
};

export type ProjectSnapshot = {
  root: string;
  meta: ProjectMeta;
  /** Collection format id from the loader (e.g. open collection YAML or legacy loris). */
  format: string;
  environments: EnvironmentSummary[];
  collections: CollectionNode[];
};

export type HttpResponseView = {
  status: number;
  statusText: string;
  headers: KeyValue[];
  body: string;
  bodyJson: unknown | null;
  elapsedMs: number;
  sizeBytes: number;
  url: string;
};

export type VaultStatus = {
  exists: boolean;
  unlocked: boolean;
  secretNames: string[];
};

export type EnvironmentFile = {
  name: string;
  vars: Record<string, string | { $secret: string }>;
};

export type GitInfo = {
  isRepo: boolean;
  branch: string | null;
  dirty: boolean;
  root: string | null;
};
