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
 * Resolves a local MediaStore item to a shareable file:// URI (caching if needed).
 */
async function resolveLocalShareUri(localItem, index = 0) {
  if (localItem?.uri && String(localItem.uri).startsWith('file://')) {
    return localItem.uri;
  }
  const file = await localMediaToFile(localItem);
  const base64 = await blobToBase64(file);
  const safeName = (localItem.displayName || 'share_file').replace(/[^a-zA-Z0-9._-]/g, '_');
  const cachePath = `share_${Date.now()}_${index}_${safeName}`;
  await Filesystem.writeFile({
    path: cachePath,
    data: base64,
    directory: Directory.Cache,
  });
  const { uri } = await Filesystem.getUri({
    path: cachePath,
    directory: Directory.Cache,
  });
  return uri;
}

/**
 * Shares an on-device file using the native Android Share sheet.
 */
export async function shareLocalMedia(localItem) {
  return shareLocalMediaBatch([localItem]);
}

/**
 * Shares one or more on-device files using the native Android Share sheet.
 */
export async function shareLocalMediaBatch(localItems) {
  const list = (localItems || []).filter(Boolean);
  if (list.length === 0) return { shared: false, method: 'empty' };
  if (!Capacitor.isNativePlatform()) {
    throw new Error('Native device sharing is only available in the Android app.');
  }
  const title = list.length === 1 ? list[0].displayName : `${list.length} items from PhotoVault`;
  try {
    await Share.share({
      title,
      files: list.map((item) => item.uri),
    });
    return { shared: true, method: 'native' };
  } catch {
    const uris = [];
    for (let i = 0; i < list.length; i += 1) {
      uris.push(await resolveLocalShareUri(list[i], i));
    }
    await Share.share({
      title,
      files: uris,
    });
    return { shared: true, method: 'native-cached' };
  }
}

async function cacheRemoteFileUri(filename, downloadUrl, index = 0) {
  const safeName = (filename || 'photovault_file').replace(/[^a-zA-Z0-9._-]/g, '_');
  const cachePath = `pv_${Date.now()}_${index}_${safeName}`;
  await Filesystem.downloadFile({
    url: downloadUrl,
    path: cachePath,
    directory: Directory.Cache,
  });
  const { uri } = await Filesystem.getUri({
    path: cachePath,
    directory: Directory.Cache,
  });
  return { uri, cachePath, safeName };
}

/**
 * Shares a cloud file:
 * - On Android APK: downloads to Directory.Cache via @capacitor/filesystem and invokes native Share.
 * - On Web: uses navigator.share or copies the download URL to clipboard.
 */
export async function shareCloudFile({ filename, downloadUrl }) {
  return shareCloudFilesBatch([{ filename, downloadUrl }]);
}

/**
 * Shares one or more cloud files via native Share sheet (Android) or Web Share / clipboard.
 */
export async function shareCloudFilesBatch(items) {
  const list = (items || []).filter((item) => item?.downloadUrl);
  if (list.length === 0) {
    throw new Error('No shareable link available.');
  }

  if (Capacitor.isNativePlatform()) {
    const uris = [];
    for (let i = 0; i < list.length; i += 1) {
      const { uri } = await cacheRemoteFileUri(list[i].filename, list[i].downloadUrl, i);
      uris.push(uri);
    }
    await Share.share({
      title: list.length === 1 ? list[0].filename : `${list.length} files from PhotoVault`,
      files: uris,
    });
    return { shared: true, method: 'native' };
  }

  if (list.length === 1 && typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({
        title: list[0].filename,
        url: list[0].downloadUrl,
      });
      return { shared: true, method: 'web-share' };
    } catch (err) {
      if (err?.name === 'AbortError') {
        return { shared: false, method: 'cancelled' };
      }
    }
  }

  const text = list.map((item) => `${item.filename}: ${item.downloadUrl}`).join('\n');
  if (list.length > 1 && typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({
        title: `${list.length} files from PhotoVault`,
        text,
      });
      return { shared: true, method: 'web-share' };
    } catch (err) {
      if (err?.name === 'AbortError') {
        return { shared: false, method: 'cancelled' };
      }
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(list.length === 1 ? list[0].downloadUrl : text);
    return { shared: true, method: 'copied' };
  }

  throw new Error('Sharing is not supported in this browser.');
}

/**
 * Downloads a cloud file to device storage (MediaStore PhotoVault album on Android, browser download on Web).
 */
export async function downloadCloudFile({ filename, downloadUrl, mimeType = '' }) {
  if (!downloadUrl) {
    throw new Error('No download URL available for this file.');
  }

  if (Capacitor.isNativePlatform()) {
    const mime = String(mimeType || '').toLowerCase();
    const isImage = mime.startsWith('image/');
    const isVideo = mime.startsWith('video/');

    if (isImage || isVideo) {
      const { uri } = await cacheRemoteFileUri(filename, downloadUrl);
      const saveRes = await CapacitorMediaStore.saveMedia({
        data: uri,
        fileName: filename || `PhotoVault_${Date.now()}`,
        mediaType: isVideo ? 'video' : 'image',
        albumName: 'PhotoVault',
      });
      if (saveRes && saveRes.success === false) {
        throw new Error(saveRes.error || 'Failed to save media to device');
      }
      return { saved: true, method: 'mediastore', uri: saveRes?.uri };
    }

    const safeName = (filename || `PhotoVault_${Date.now()}`).replace(/[^a-zA-Z0-9._-]/g, '_');
    await Filesystem.downloadFile({
      url: downloadUrl,
      path: `PhotoVault/${safeName}`,
      directory: Directory.Documents,
      recursive: true,
    });
    return { saved: true, method: 'documents' };
  }

  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = filename || 'download';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return { saved: true, method: 'browser' };
}

