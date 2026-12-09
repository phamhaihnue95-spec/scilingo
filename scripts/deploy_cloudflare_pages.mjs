#!/usr/bin/env node
/**
 * Deploy SciLingo static frontend build (`frontend/dist`) to Cloudflare Pages via Direct Upload API.
 *
 * Uses zero external npm dependencies (Node.js 22+ built-in fetch, FormData, crypto, fs).
 *
 * Modes:
 *   1. Default (CI / full deploy):
 *      Requires env: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID
 *      Optional env: CLOUDFLARE_PAGES_PROJECT (default: "scilingo-edu"), DIST_DIR (default: "<repo>/frontend/dist")
 *
 *   2. --upload-with-jwt <outManifestJsonPath>
 *      Requires env: CLOUDFLARE_UPLOAD_JWT
 *      Checks missing assets, uploads them in batches, upserts hashes, and writes the manifest JSON.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CF_API_BASE = "https://api.cloudflare.com/client/v4";
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, "..");
const DEFAULT_DIST_DIR = path.resolve(REPO_ROOT, "frontend", "dist");

const MAX_BATCH_BYTES = 8 * 1024 * 1024;
const MAX_BATCH_FILES = 40;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
};

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] || "application/octet-stream";
}

function collectPagesAssets(distDir) {
  if (!fs.existsSync(distDir)) {
    throw new Error(`Build output directory not found: ${distDir}`);
  }

  const manifest = {};
  const byHash = new Map();
  let fileCount = 0;
  let totalBytes = 0;

  function walk(currentDir, relativeDir = "") {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      const relPath = relativeDir ? path.join(relativeDir, entry.name) : entry.name;

      if (entry.isDirectory()) {
        walk(fullPath, relPath);
      } else if (entry.isFile()) {
        const buffer = fs.readFileSync(fullPath);
        const ext = path.extname(relPath).substring(1).toLowerCase();
        const base64 = buffer.toString("base64");
        const hash = crypto
          .createHash("sha256")
          .update(base64 + ext)
          .digest("hex")
          .slice(0, 32);

        const manifestPath = `/${relPath.replace(/\\/g, "/")}`;
        manifest[manifestPath] = hash;
        if (!byHash.has(hash)) {
          byHash.set(hash, {
            hash,
            fullPath,
            manifestPath,
            mimeType: getMimeType(relPath),
            size: buffer.length,
          });
        }
        fileCount += 1;
        totalBytes += buffer.length;
      }
    }
  }

  walk(distDir);
  if (fileCount === 0) {
    throw new Error(`No files found inside build output directory: ${distDir}`);
  }

  return { manifest, byHash, fileCount, totalBytes };
}

async function cfRequest(endpointPath, bearerToken, init = {}) {
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", `Bearer ${bearerToken}`);
  const response = await fetch(`${CF_API_BASE}${endpointPath}`, { ...init, headers });
  const text = await response.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(
      `Cloudflare API ${init.method || "GET"} ${endpointPath} returned non-JSON HTTP ${response.status}`,
    );
  }
  if (!response.ok || parsed.success === false) {
    const errs = (parsed.errors || [])
      .map((e) => `${e.code ?? "?"}: ${e.message ?? "Unknown error"}`)
      .join("; ");
    throw new Error(
      `Cloudflare API ${init.method || "GET"} ${endpointPath} failed (HTTP ${response.status}): ${errs || text.slice(0, 300)}`,
    );
  }
  return parsed;
}

async function uploadPagesAssets({ uploadJwt, byHash }) {
  const allHashes = Array.from(byHash.keys());

  const missingRes = await cfRequest("/pages/assets/check-missing", uploadJwt, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ hashes: allHashes }),
  });

  const missingHashes = Array.isArray(missingRes.result) ? missingRes.result : allHashes;
  console.log(`Pages assets: ${allHashes.length} unique, ${missingHashes.length} to upload.`);

  const batches = [];
  let currentBatch = [];
  let currentBytes = 0;

  for (const hash of missingHashes) {
    const asset = byHash.get(hash);
    if (!asset) continue;
    const approxBytes = Math.ceil(asset.size * 1.35);
    if (
      currentBatch.length > 0 &&
      (currentBatch.length >= MAX_BATCH_FILES || currentBytes + approxBytes > MAX_BATCH_BYTES)
    ) {
      batches.push(currentBatch);
      currentBatch = [];
      currentBytes = 0;
    }
    currentBatch.push(asset);
    currentBytes += approxBytes;
  }
  if (currentBatch.length > 0) {
    batches.push(currentBatch);
  }

  for (let i = 0; i < batches.length; i += 1) {
    const batch = batches[i];
    const payload = batch.map((asset) => ({
      key: asset.hash,
      value: fs.readFileSync(asset.fullPath).toString("base64"),
      metadata: { contentType: asset.mimeType },
      base64: true,
    }));

    await cfRequest("/pages/assets/upload", uploadJwt, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    console.log(`Uploaded batch ${i + 1}/${batches.length} (${batch.length} files).`);
  }

  await cfRequest("/pages/assets/upsert-hashes", uploadJwt, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ hashes: allHashes }),
  });
  console.log(`Upserted ${allHashes.length} asset hashes.`);
}

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

async function main() {
  const args = process.argv.slice(2);
  const distDir = path.resolve(process.env.DIST_DIR || DEFAULT_DIST_DIR);
  const { manifest, byHash, fileCount, totalBytes } = collectPagesAssets(distDir);
  console.log(`Collected ${fileCount} files (${totalBytes} bytes) from ${distDir}.`);

  if (args[0] === "--upload-with-jwt") {
    const outManifestPath = args[1];
    if (!outManifestPath) {
      throw new Error("Usage: deploy_cloudflare_pages.mjs --upload-with-jwt <outManifestPath>");
    }
    const uploadJwt = requireEnv("CLOUDFLARE_UPLOAD_JWT");
    await uploadPagesAssets({ uploadJwt, byHash });
    fs.mkdirSync(path.dirname(path.resolve(outManifestPath)), { recursive: true });
    fs.writeFileSync(path.resolve(outManifestPath), JSON.stringify(manifest), "utf8");
    console.log(`Manifest written -> ${outManifestPath}`);
    return;
  }

  const apiToken = requireEnv("CLOUDFLARE_API_TOKEN");
  const accountId = requireEnv("CLOUDFLARE_ACCOUNT_ID");
  const projectName = (process.env.CLOUDFLARE_PAGES_PROJECT || "scilingo-edu").trim();

  const tokenRes = await cfRequest(
    `/accounts/${accountId}/pages/projects/${projectName}/upload-token`,
    apiToken,
    { method: "GET" },
  );
  const uploadJwt = tokenRes.result?.jwt;
  if (!uploadJwt) {
    throw new Error("Cloudflare Pages upload-token did not return a JWT.");
  }

  await uploadPagesAssets({ uploadJwt, byHash });

  const form = new FormData();
  form.append("manifest", JSON.stringify(manifest));
  form.append("branch", "main");

  const deployRes = await cfRequest(
    `/accounts/${accountId}/pages/projects/${projectName}/deployments`,
    apiToken,
    {
      method: "POST",
      body: form,
    },
  );
  console.log(
    `Deployed Cloudflare Pages "${projectName}" -> ${deployRes.result?.url || `https://${projectName}.pages.dev`}`,
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
