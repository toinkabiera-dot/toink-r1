import { randomUUID } from "node:crypto";
import { Storage, type File } from "@google-cloud/storage";

const REPLIT_SIDECAR_ENDPOINT = "http://127.0.0.1:1106";
const APP_STORAGE_MEDIA_KEY_PATTERN =
  /^\/objects\/uploads\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const appStorageClient = new Storage({
  credentials: {
    audience: "replit",
    subject_token_type: "access_token",
    token_url: `${REPLIT_SIDECAR_ENDPOINT}/token`,
    type: "external_account",
    credential_source: {
      url: `${REPLIT_SIDECAR_ENDPOINT}/credential`,
      format: {
        type: "json",
        subject_token_field_name: "access_token",
      },
    },
    universe_domain: "googleapis.com",
  },
  projectId: "",
});

export function isAppStorageMediaKey(mediaKey: string): boolean {
  return APP_STORAGE_MEDIA_KEY_PATTERN.test(mediaKey);
}

export async function createPostMediaUploadTicket(): Promise<{
  mediaKey: string;
  uploadUrl: string;
}> {
  const privateObjectDir = getPrivateObjectDir();
  const objectId = randomUUID();
  const objectPath = `${privateObjectDir}/uploads/${objectId}`;
  const { bucketName, objectName } = parseObjectPath(objectPath);
  const uploadUrl = await signObjectURL(bucketName, objectName, "PUT", 900);

  return {
    mediaKey: `/objects/uploads/${objectId}`,
    uploadUrl,
  };
}

export function getPostMediaFile(mediaKey: string): File {
  if (!isAppStorageMediaKey(mediaKey)) {
    throw new Error("Invalid App Storage media path.");
  }
  const privateObjectDir = getPrivateObjectDir();
  const entityPath = mediaKey.slice("/objects/".length);
  const { bucketName, objectName } = parseObjectPath(
    `${privateObjectDir}/${entityPath}`,
  );
  return appStorageClient.bucket(bucketName).file(objectName);
}

function getPrivateObjectDir(): string {
  const privateObjectDir = (process.env.PRIVATE_OBJECT_DIR ?? "").replace(/\/+$/, "");
  if (!privateObjectDir) {
    throw new Error("PRIVATE_OBJECT_DIR is not configured for App Storage.");
  }
  return privateObjectDir;
}

function parseObjectPath(path: string): {
  bucketName: string;
  objectName: string;
} {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const pathParts = normalizedPath.split("/");
  if (pathParts.length < 3 || !pathParts[1] || !pathParts.slice(2).join("/")) {
    throw new Error("Invalid App Storage object path.");
  }
  return {
    bucketName: pathParts[1],
    objectName: pathParts.slice(2).join("/"),
  };
}

async function signObjectURL(
  bucketName: string,
  objectName: string,
  method: "PUT",
  ttlSec: number,
): Promise<string> {
  const response = await fetch(
    `${REPLIT_SIDECAR_ENDPOINT}/object-storage/signed-object-url`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bucket_name: bucketName,
        object_name: objectName,
        method,
        expires_at: new Date(Date.now() + ttlSec * 1000).toISOString(),
      }),
      signal: AbortSignal.timeout(30_000),
    },
  );
  if (!response.ok) {
    throw new Error(`Failed to create App Storage upload URL (${response.status}).`);
  }
  const result = (await response.json()) as { signed_url?: unknown };
  if (typeof result.signed_url !== "string") {
    throw new Error("App Storage returned an invalid upload URL.");
  }
  return result.signed_url;
}
