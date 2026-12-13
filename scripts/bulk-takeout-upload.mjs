/**
 * PhotoVault 60GB — Bulk Google Takeout Folder Uploader
 * Usage:
 *   node scripts/bulk-takeout-upload.mjs "D:\Path\To\Takeout\Google Photos"
 *
 * - Recursively scans all subfolders
 * - Automatically ignores .json metadata files and non-media clutter
 * - Uploads in lightweight batches (10 files at a time) to http://localhost:5000/api/media/upload
 * - Relies on PhotoVault's SHA-256 Hash Guard to skip duplicates and auto-rollover accounts at 14.5 GB
 */

import fs from 'fs';
import path from 'path';

const API_URL = process.env.PHOTOVAULT_API_URL || 'http://localhost:5000/api/media/upload';
const BATCH_SIZE = 10;

const MEDIA_EXTENSIONS = new Set([
  '.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.heif', '.bmp',
  '.mp4', '.mov', '.mkv', '.avi', '.webm', '.3gp', '.m4v',
]);

const MIME_MAP = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.bmp': 'image/bmp',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.webm': 'video/webm',
  '.3gp': 'video/3gpp',
  '.m4v': 'video/x-m4v',
};

function collectMediaFiles(dirPath, results = []) {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      collectMediaFiles(fullPath, results);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (MEDIA_EXTENSIONS.has(ext)) {
        results.push(fullPath);
      }
    }
  }
  return results;
}

async function uploadBatch(filePaths) {
  const formData = new FormData();
  for (const fp of filePaths) {
    const ext = path.extname(fp).toLowerCase();
    const mime = MIME_MAP[ext] || 'application/octet-stream';
    const buffer = await fs.promises.readFile(fp);
    const blob = new Blob([buffer], { type: mime });
    formData.append('files', blob, path.basename(fp));
  }

  const res = await fetch(API_URL, {
    method: 'POST',
    body: formData,
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

async function main() {
  const targetDir = process.argv[2];
  if (!targetDir) {
    console.error('Usage: node scripts/bulk-takeout-upload.mjs "C:\\Path\\To\\Takeout\\Google Photos"');
    process.exit(1);
  }

  const resolvedDir = path.resolve(targetDir);
  if (!fs.existsSync(resolvedDir)) {
    console.error(`Folder not found: ${resolvedDir}`);
    process.exit(1);
  }

  console.log(`Scanning folder: ${resolvedDir}`);
  const allFiles = collectMediaFiles(resolvedDir);
  console.log(`Found ${allFiles.length} media files (all .json metadata files ignored).`);

  if (allFiles.length === 0) {
    console.log('Nothing to upload.');
    return;
  }

  let totalUploaded = 0;
  let totalSkipped = 0;
  let totalErrors = 0;

  for (let i = 0; i < allFiles.length; i += BATCH_SIZE) {
    const batch = allFiles.slice(i, i + BATCH_SIZE);
    const batchNum = Math.floor(i / BATCH_SIZE) + 1;
    const totalBatches = Math.ceil(allFiles.length / BATCH_SIZE);

    try {
      const res = await uploadBatch(batch);
      const uploadedCount = res.uploaded?.length || 0;
      const skippedCount = res.skippedDuplicates?.length || 0;
      totalUploaded += uploadedCount;
      totalSkipped += skippedCount;

      const processed = Math.min(i + BATCH_SIZE, allFiles.length);
      console.log(
        `[Batch ${batchNum}/${totalBatches}] Processed ${processed}/${allFiles.length} | +${uploadedCount} uploaded, ${skippedCount} duplicates skipped`
      );
    } catch (err) {
      totalErrors += batch.length;
      console.error(`[Batch ${batchNum}/${totalBatches}] ERROR: ${err.message}`);
      fs.appendFileSync(
        'upload-errors.log',
        `${new Date().toISOString()} | Batch ${batchNum} failed (${err.message}): ${batch.join(', ')}\n`
      );
    }
  }

  console.log('\n=== Bulk Takeout Sync Complete ===');
  console.log(`Total Uploaded (Unique): ${totalUploaded}`);
  console.log(`Total Skipped (Duplicates): ${totalSkipped}`);
  console.log(`Total Failed: ${totalErrors}`);
  if (totalErrors > 0) {
    console.log('See upload-errors.log for failed file paths.');
  }
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
