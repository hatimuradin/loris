import { invoke } from "@tauri-apps/api/core";
import type {
  EnvironmentFile,
  GitInfo,
  HttpResponseView,
  ProjectSnapshot,
  RequestFile,
  VaultStatus,
} from "../types";

export function openProject(path: string) {
  return invoke<ProjectSnapshot>("open_project", { path });
}

export function initProject(path: string, name: string) {
  return invoke<ProjectSnapshot>("init_project", { path, name });
}

export function initWorkspace(path: string, name: string) {
  return invoke<ProjectSnapshot>("init_workspace", { path, name });
}

export function exportToBruno(path: string) {
  return invoke<ProjectSnapshot>("export_to_bruno", { path });
}

export function gitInfo(path: string) {
  return invoke<GitInfo>("git_info", { path });
}

export function createFolder(
  projectRoot: string,
  parentRelative: string,
  name: string,
) {
  return invoke<ProjectSnapshot>("create_folder", {
    projectRoot,
    parentRelative,
    name,
  });
}

export function createRequest(
  projectRoot: string,
  parentRelative: string,
  name: string,
  method = "GET",
) {
  return invoke<ProjectSnapshot>("create_request", {
    projectRoot,
    parentRelative,
    name,
    method,
  });
}

export function cloneRequest(projectRoot: string, relativePath: string) {
  return invoke<ProjectSnapshot>("clone_request", {
    projectRoot,
    relativePath,
  });
}

export function cloneFolder(projectRoot: string, relativePath: string) {
  return invoke<ProjectSnapshot>("clone_folder", {
    projectRoot,
    relativePath,
  });
}

export function renameItem(
  projectRoot: string,
  relativePath: string,
  newName: string,
) {
  return invoke<ProjectSnapshot>("rename_item", {
    projectRoot,
    relativePath,
    newName,
  });
}

export function deleteItem(projectRoot: string, relativePath: string) {
  return invoke<ProjectSnapshot>("delete_item", {
    projectRoot,
    relativePath,
  });
}

export function moveItem(
  projectRoot: string,
  relativePath: string,
  destFolderRelative: string,
) {
  return invoke<ProjectSnapshot>("move_item", {
    projectRoot,
    relativePath,
    destFolderRelative,
  });
}

export function saveRequest(
  projectRoot: string,
  relativePath: string,
  request: RequestFile,
) {
  return invoke<void>("save_request", {
    input: { projectRoot, relativePath, request },
    vaultPassword: null,
  });
}

export function saveEnvironment(
  projectRoot: string,
  relativePath: string,
  environment: EnvironmentFile,
) {
  return invoke<void>("save_environment", {
    input: { projectRoot, relativePath, environment },
    vaultPassword: null,
  });
}

export function sendRequest(input: {
  projectRoot: string;
  method: string;
  url: string;
  headers: RequestFile["headers"];
  query: RequestFile["query"];
  body: RequestFile["body"];
  auth: RequestFile["auth"];
  requestPath: string | null;
  environmentPath: string | null;
}) {
  return invoke<HttpResponseView>("send_request", {
    input: {
      projectRoot: input.projectRoot,
      method: input.method,
      url: input.url,
      headers: input.headers,
      query: input.query,
      body: input.body,
      auth: input.auth,
      requestPath: input.requestPath,
      environmentPath: input.environmentPath,
      vaultPassword: null,
    },
  });
}

export function getFolderAuth(projectRoot: string, relativePath: string) {
  return invoke<RequestFile["auth"]>("get_folder_auth", {
    projectRoot,
    relativePath,
  });
}

export function setFolderAuth(
  projectRoot: string,
  relativePath: string,
  authConfig: RequestFile["auth"],
) {
  return invoke<ProjectSnapshot>("set_folder_auth", {
    projectRoot,
    relativePath,
    authConfig,
  });
}

export function vaultStatus(projectRoot: string) {
  return invoke<VaultStatus>("vault_status", { projectRoot });
}

export function vaultCreate(projectRoot: string, password: string) {
  return invoke<VaultStatus>("vault_create", { projectRoot, password });
}

export function vaultUnlock(projectRoot: string, password: string) {
  return invoke<VaultStatus>("vault_unlock", { projectRoot, password });
}

export function vaultLock(projectRoot: string) {
  return invoke<VaultStatus>("vault_lock", { projectRoot });
}

export function vaultSetSecret(projectRoot: string, name: string, value: string) {
  return invoke<VaultStatus>("vault_set_secret", { projectRoot, name, value });
}

export function vaultDeleteSecret(projectRoot: string, name: string) {
  return invoke<VaultStatus>("vault_delete_secret", { projectRoot, name });
}

export function interpolateTexts(
  projectRoot: string,
  environmentPath: string | null,
  texts: string[],
) {
  return invoke<string[]>("interpolate_texts", {
    projectRoot,
    environmentPath,
    texts,
  });
}
