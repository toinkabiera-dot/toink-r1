import { randomUUID } from "node:crypto";
import { Storage, type File } from "@google-cloud/storage";
import Database from "@replit/database";

const REPLIT_SIDECAR_ENDPOINT = "http://127.0.0.1:1106";
const APP_STORAGE_MEDIA_KEY_PATTERN =
  /^\/objects\/uploads\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const ANDROID_APK_MAX_BYTES = 200 * 1024 * 1024;
export const ANDROID_APK_CONTENT_TYPE = "application/vnd.android.package-archive";
const ANDROID_APK_RELEASE_KEY = "admin_android_apk_release";
const androidApkReleaseDb = new Database();
type AndroidApkTarget = "admin" | "mobile";
const releaseKeyByTarget: Record<AndroidApkTarget, string> = {
  admin: ANDROID_APK_RELEASE_KEY,
  mobile: "mobile_android_apk_release",
};

export type AndroidApkRelease = {
  mediaKey: string;
  version: string;
  uploadedAt: string;
};

export class AndroidApkValidationError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 413,
  ) {
    super(message);
    this.name = "AndroidApkValidationError";
  }
}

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

export async function getAndroidApkRelease(target: AndroidApkTarget = "admin"): Promise<AndroidApkRelease | null> {
  const raw = await androidApkReleaseDb.get(releaseKeyByTarget[target]);
  let value: unknown = raw;
  if (typeof raw === "object" && raw !== null && "ok" in raw) {
    const wrapped = raw as {
      ok: boolean;
      value?: unknown;
      error?: { statusCode?: number };
    };
    if (!wrapped.ok) {
      // Replit DB reports a missing key as a failed result with HTTP 404.
      // Treat that as an unset release so callers can use the bundled fallback APK.
      if (wrapped.error?.statusCode === 404) return null;
      throw new Error("Could not read the active Android app release.");
    }
    value = wrapped.value;
  }
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw new Error("The active Android app release record is invalid.");
  }

  const release = JSON.parse(value) as Partial<AndroidApkRelease>;
  if (
    typeof release.mediaKey !== "string" ||
    !isAppStorageMediaKey(release.mediaKey) ||
    typeof release.version !== "string" ||
    !release.version.trim() ||
    typeof release.uploadedAt !== "string" ||
    !Number.isFinite(Date.parse(release.uploadedAt))
  ) {
    throw new Error("The active Android app release record is invalid.");
  }
  return release as AndroidApkRelease;
}

export async function activateAndroidApkRelease(
  mediaKey: string,
  version: string,
  target: AndroidApkTarget = "admin",
): Promise<AndroidApkRelease> {
  const release: AndroidApkRelease = {
    mediaKey,
    version: version.trim(),
    uploadedAt: new Date().toISOString(),
  };
  const result = await androidApkReleaseDb.set(releaseKeyByTarget[target], JSON.stringify(release));
  if (typeof result === "object" && result !== null && "ok" in result && !result.ok) {
    throw new Error("Could not activate the new Android app release.");
  }
  return release;
}

export async function validateAndroidApkUpload(mediaKey: string): Promise<number> {
  if (!isAppStorageMediaKey(mediaKey)) {
    throw new AndroidApkValidationError("The uploaded APK reference is invalid.", 400);
  }

  const file = getPostMediaFile(mediaKey);
  const [exists] = await file.exists();
  if (!exists) {
    throw new AndroidApkValidationError("The APK upload is missing. Upload the file again.", 400);
  }

  const [metadata] = await file.getMetadata();
  const size = Number(metadata.size ?? 0);
  if (!Number.isSafeInteger(size) || size <= 0) {
    throw new AndroidApkValidationError("The APK is empty or unreadable.", 400);
  }
  if (size > ANDROID_APK_MAX_BYTES) {
    throw new AndroidApkValidationError("APK files must be 200 MB or smaller.", 413);
  }
  if (metadata.contentType !== ANDROID_APK_CONTENT_TYPE) {
    throw new AndroidApkValidationError("The uploaded file is not an Android APK.", 400);
  }

  const [header] = await file.download({ start: 0, end: Math.min(size - 1, 3) });
  if (header.length < 4 || header.toString("binary", 0, 4) !== "PK\u0003\u0004") {
    throw new AndroidApkValidationError("The uploaded file is not a valid APK archive.", 400);
  }

  // The ZIP end-of-central-directory record is within the final 65,557 bytes.
  const tailLength = Math.min(size, 65_557);
  const [tail] = await file.download({ start: size - tailLength, end: size - 1 });
  let eocdOffset = -1;
  for (let i = tail.length - 22; i >= 0; i -= 1) {
    if (
      tail.readUInt32LE(i) === 0x06054b50 &&
      i + 22 + tail.readUInt16LE(i + 20) === tail.length
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new AndroidApkValidationError("The uploaded file is not a valid APK archive.", 400);
  }

  const diskNumber = tail.readUInt16LE(eocdOffset + 4);
  const centralDirectoryDisk = tail.readUInt16LE(eocdOffset + 6);
  const entriesOnDisk = tail.readUInt16LE(eocdOffset + 8);
  const entryCount = tail.readUInt16LE(eocdOffset + 10);
  const centralDirectorySize = tail.readUInt32LE(eocdOffset + 12);
  const centralDirectoryOffset = tail.readUInt32LE(eocdOffset + 16);
  const eocdAbsoluteOffset = size - tailLength + eocdOffset;
  if (
    diskNumber !== 0 ||
    centralDirectoryDisk !== 0 ||
    entriesOnDisk !== entryCount ||
    entryCount === 0 ||
    centralDirectorySize === 0xffffffff ||
    centralDirectoryOffset === 0xffffffff ||
    centralDirectorySize > 16 * 1024 * 1024 ||
    centralDirectoryOffset + centralDirectorySize > eocdAbsoluteOffset
  ) {
    throw new AndroidApkValidationError("The uploaded file is not a supported APK archive.", 400);
  }

  const [directory] = await file.download({
    start: centralDirectoryOffset,
    end: centralDirectoryOffset + centralDirectorySize - 1,
  });
  let offset = 0;
  let hasAndroidManifest = false;
  while (offset + 46 <= directory.length) {
    if (directory.readUInt32LE(offset) !== 0x02014b50) break;
    const fileNameLength = directory.readUInt16LE(offset + 28);
    const extraLength = directory.readUInt16LE(offset + 30);
    const commentLength = directory.readUInt16LE(offset + 32);
    const recordEnd = offset + 46 + fileNameLength + extraLength + commentLength;
    if (recordEnd > directory.length) break;
    const fileName = directory.toString("utf8", offset + 46, offset + 46 + fileNameLength);
    if (fileName === "AndroidManifest.xml") hasAndroidManifest = true;
    offset = recordEnd;
  }
  if (!hasAndroidManifest) {
    throw new AndroidApkValidationError("The archive does not contain an Android app manifest.", 400);
  }

  return size;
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
