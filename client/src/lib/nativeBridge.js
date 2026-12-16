import { Capacitor } from '@capacitor/core';
import { CapacitorMediaStore } from '@odion-cloud/capacitor-mediastore';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export function isNativePlatform() {
  return Capacitor.isNativePlatform();
}

export function toWebViewSrc(uri) {
  if (!uri) return '';
  return Capacitor.isNativePlatform() ? Capacitor.convertFileSrc(uri) : uri;
}

function isPermissionGranted(status) {
  if (!status) return false;
  return (
    status.readMediaImages === 'granted' ||
    status.readMediaVideo === 'granted' ||
    status.readMediaVisualUserSelected === 'granted' ||
    status.readExternalStorage === 'granted'
  );
}

/**
 * Requests Android MediaStore permissions and fetches up to `limit` local photos & videos.
 */
export async function fetchOnDeviceMedia(limit = 200) {
  if (!Capacitor.isNativePlatform()) {
    return { granted: false, items: [] };
  }

  let perm = await CapacitorMediaStore.checkPermissions();
  if (!isPermissionGranted(perm)) {
    perm = await CapacitorMediaStore.requestPermissions({ types: ['images', 'video'] });
  }
  if (!isPermissionGranted(perm)) {
    return { granted: false, items: [] };
  }

  const [imgRes, vidRes] = await Promise.all([
    CapacitorMediaStore.getMediasByType({
      mediaType: 'image',
      limit,
      sortBy: 'DATE_ADDED',
      sortOrder: 'DESC',
    }),
    CapacitorMediaStore.getMediasByType({
      mediaType: 'video',
      limit,
      sortBy: 'DATE_ADDED',
      sortOrder: 'DESC',
    }),
  ]);

  const combined = [...(imgRes?.media || []), ...(vidRes?.media || [])].sort(
    (a, b) => Number(b.dateAdded || b.dateModified || 0) - Number(a.dateAdded || a.dateModified || 0)
  );

  return { granted: true, items: combined };
}

function base64ToUint8Array(base64) {
  const clean = base64.includes(',') ? base64.split(',').pop() : base64;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Converts a native MediaStore URI into a browser File for direct-to-Drive SHA-256 hashing & chunked upload.
 */
export async function localMediaToFile(localItem) {
  const name = localItem.displayName || `media_${localItem.id}`;
  const mime = localItem.mimeType || 'application/octet-stream';

  try {
    const webUrl = Capacitor.convertFileSrc(localItem.uri);
    const resp = await fetch(webUrl);
    if (resp.ok) {
      const blob = await resp.blob();
      return new File([blob], name, { type: blob.type || mime });
    }
  } catch {
    // Fall back to Capacitor Filesystem base64 read
  }

  const readRes = await Filesystem.readFile({ path: localItem.uri });
  const bytes = base64ToUint8Array(String(readRes.data || ''));
  return new File([bytes], name, { type: mime });
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to encode file for sharing'));
    reader.onloadend = () => {
      const result = String(reader.result || '');
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.readAsDataURL(blob);
  });
}

/**
 * Shares an on-device file using the native Android Share sheet.
 */
export async function shareLocalMedia(localItem) {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('Native device sharing is only available in the Android app.');
  }
  try {
    await Share.share({
      title: localItem.displayName,
      files: [localItem.uri],
    });
    return { shared: true, method: 'native' };
  } catch (err) {
    // If Android requires a file:// URI instead of content://, copy into Directory.Cache first
    const file = await localMediaToFile(localItem);
    const base64 = await blobToBase64(file);
    const safeName = (localItem.displayName || 'share_file').replace(/[^a-zA-Z0-9._-]/g, '_');
    const cachePath = `share_${Date.now()}_${safeName}`;
    await Filesystem.writeFile({
      path: cachePath,
      data: base64,
      directory: Directory.Cache,
    });
    const { uri } = await Filesystem.getUri({
      path: cachePath,
      directory: Directory.Cache,
    });
    await Share.share({
      title: localItem.displayName,
      files: [uri],
    });
    return { shared: true, method: 'native-cached' };
  }
}

/**
 * Shares a cloud file:
 * - On Android APK: downloads to Directory.Cache via @capacitor/filesystem and invokes native Share.
 * - On Web: uses navigator.share or copies the download URL to clipboard.
 */
export async function shareCloudFile({ filename, downloadUrl }) {
  if (Capacitor.isNativePlatform()) {
    const safeName = (filename || 'photovault_file').replace(/[^a-zA-Z0-9._-]/g, '_');
    const cachePath = `share_${Date.now()}_${safeName}`;
    await Filesystem.downloadFile({
      url: downloadUrl,
      path: cachePath,
      directory: Directory.Cache,
    });
    const { uri } = await Filesystem.getUri({
      path: cachePath,
      directory: Directory.Cache,
    });
    await Share.share({
      title: filename,
      files: [uri],
    });
    return { shared: true, method: 'native' };
  }

  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({
        title: filename,
        url: downloadUrl,
      });
      return { shared: true, method: 'web-share' };
    } catch (err) {
      if (err?.name === 'AbortError') {
        return { shared: false, method: 'cancelled' };
      }
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(downloadUrl);
    return { shared: true, method: 'copied' };
  }

  throw new Error('Sharing is not supported in this browser.');
}

