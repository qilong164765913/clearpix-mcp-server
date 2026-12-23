#!/usr/bin/env node
/**
 * clearpix-mcp-server — Zero-Dependency Official MCP Server (stdio JSON-RPC 2.0)
 *
 * Connects Claude Code, Claude Desktop, Cursor, Windsurf, VS Code Copilot,
 * Antigravity, Codex, and OpenClaw to ClearPix AI's Commercial GPU REST API:
 *   Remote HTTP MCP : https://clearpixai.com/api/mcp (zero-install alternative)
 *   AI Setup Skill  : https://clearpixai.com/mcp-skill.md
 *   REST Base URL   : https://clearpixai.com/api/v1
 *   OpenAPI 3.1     : https://clearpixai.com/openapi.json
 *   Auth            : CLEARPIX_API_KEY (prefix: cpx_live_..., 20 free starter credits)
 *
 * Extra local-disk superpower over Remote HTTP:
 *   Reads local image_path / video_path files from disk and optionally writes
 *   restored 4K outputs directly to save_to_path!
 */

import fs from "node:fs/promises";
import path from "node:path";
import readline from "node:readline";

const SERVER_NAME = "clearpix-mcp-server";
const SERVER_VERSION = "1.0.0";
const SUPPORTED_PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const DEFAULT_PROTOCOL = "2024-11-05";
const DEFAULT_BASE_URL = "https://clearpixai.com/api/v1";

function getConfig() {
  return {
    baseUrl: (process.env.CLEARPIX_API_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, ""),
    apiKey: (process.env.CLEARPIX_API_KEY || "").trim(),
    timeoutMs: Number(process.env.CLEARPIX_TIMEOUT_MS || 120000),
  };
}

const API_COSTS = {
  "image/depixelate": 1,
  "image/depixelate-4x": 3,
  "image/upscale-2x": 1,
  "image/upscale-4x": 3,
  "image/watermark-remove": 1,
  "image/background-remove": 1,
  "video/upscale-2k-15s": 4,
  "video/upscale-4k-15s": 8,
  "video/depixelate-15s": 8,
};

const API_PACKS = [
  { name: "API Starter Pack", price_usd: 4.9, credits: 250 },
  { name: "API Growth Pack", price_usd: 19.0, credits: 1300 },
  { name: "API Scale Pack", price_usd: 59.0, credits: 5000 },
];

const WEB_PACKS = [
  { name: "Quick Pass (One-Time)", price_usd: 2.99, credits: 120 },
  { name: "Creator Pack (One-Time)", price_usd: 6.99, credits: 450 },
  { name: "Studio Pack (One-Time)", price_usd: 16.99, credits: 1500 },
  { name: "Creator Pro Monthly", price_usd: 9.99, credits: 600 },
  { name: "Creator Pro Yearly", price_usd: 79.0, credits: 7200 },
];

const roundUsd = (n) => Math.round(n * 10000) / 10000;

const TOOLS = [
  {
    name: "clearpix_estimate_cost",
    description:
      "Calculate exact ClearPix AI credit usage and USD cost across Commercial API packs ($4.90/250 cr, $19/1,300 cr, $59/5,000 cr + 20 free signup credits) and Web packs ($2.99/120 cr, $6.99/450 cr, $16.99/1,500 cr), plus Seedance 2.6 / Kling 4.5 4K upscaling savings (up to 89% vs native 4K). Works completely offline with NO API key and 0 credits.",
    inputSchema: {
      type: "object",
      properties: {
        task: {
          type: "string",
          enum: [
            "video_upscale_2k",
            "video_upscale_4k",
            "video_depixelate",
            "image_upscale_2x",
            "image_upscale_4k",
            "image_depixelate_1x",
            "image_depixelate_4k",
            "image_watermark_remove",
            "image_background_remove",
          ],
          description: "Target ClearPix restoration task.",
        },
        count: { type: "integer", minimum: 1, default: 1, description: "Number of images or video clips (default: 1)." },
        duration_sec: {
          type: "number",
          minimum: 1,
          maximum: 300,
          default: 15,
          description: "Duration per video clip in seconds (default: 15; ignored for image tasks).",
        },
        ai_video_source: {
          type: "string",
          enum: ["none", "seedance_2_6", "seedance_2_5", "kling_4_5"],
          default: "none",
          description: "Optional AI video generator to compare draft+upscale cost vs native 4K generation.",
        },
      },
      required: ["task"],
    },
  },
  {
    name: "clearpix_get_account",
    description:
      "Check your independent ClearPix Commercial API credit balance (20 free starter credits on signup), active key stats, rate limits (60 rpm / 6 concurrent), and per-endpoint credit rates. Costs 0 credits.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "clearpix_upscale_image",
    description:
      "Upscale & sharpen an image to 2x HD (1 credit) or 4x True 4K (3 credits). Accepts a local file `image_path`, public `image_url`, or `image_base64`. Optionally downloads the restored output straight to `save_to_path`.",
    inputSchema: {
      type: "object",
      properties: {
        image_path: { type: "string", description: "Local filesystem path to a JPG/PNG/WebP image (max 15 MB)." },
        image_url: { type: "string", description: "Public HTTP(S) image URL." },
        image_base64: { type: "string", description: "Raw base64 or data-URI image payload." },
        scale: { type: "integer", enum: [2, 4], default: 2, description: "2 (1 credit) or 4 for True 4K (3 credits)." },
        output_format: { type: "string", enum: ["jpg", "png", "webp"], default: "png" },
        save_to_path: { type: "string", description: "Optional local file path to save the upscaled output image." },
        sync: { type: "boolean", default: true },
      },
    },
  },
  {
    name: "clearpix_depixelate_image",
    description:
      "Remove square mosaic blocks & compression pixelation while restoring natural textures (1 credit at 1x original size, or 3 credits at 4x True 4K). Accepts local `image_path`, `image_url`, or `image_base64`, and optional `save_to_path`.",
    inputSchema: {
      type: "object",
      properties: {
        image_path: { type: "string", description: "Local filesystem path to a JPG/PNG/WebP image (max 15 MB)." },
        image_url: { type: "string", description: "Public HTTP(S) image URL." },
        image_base64: { type: "string", description: "Raw base64 or data-URI image payload." },
        mode: { type: "string", enum: ["full_frame", "hybrid"], default: "full_frame" },
        scale: { type: "integer", enum: [1, 4], default: 1, description: "1 (exact dimensions, 1 cr) or 4 (True 4K, 3 cr)." },
        output_format: { type: "string", enum: ["jpg", "png", "webp"], default: "png" },
        save_to_path: { type: "string", description: "Optional local file path to save the restored image." },
        sync: { type: "boolean", default: true },
      },
    },
  },
  {
    name: "clearpix_remove_watermark",
    description:
      "Remove watermarks, text overlays, logos, or camera date stamps cleanly while reconstructing background texture (1 credit). Accepts local `image_path`, `image_url`, or `image_base64`, and optional `save_to_path`.",
    inputSchema: {
      type: "object",
      properties: {
        image_path: { type: "string", description: "Local filesystem path to a JPG/PNG/WebP image (max 15 MB)." },
        image_url: { type: "string", description: "Public HTTP(S) image URL." },
        image_base64: { type: "string", description: "Raw base64 or data-URI image payload." },
        prompt: { type: "string", description: "Optional cleanup instruction (max 180 chars)." },
        output_format: { type: "string", enum: ["jpg", "png", "webp"], default: "png" },
        save_to_path: { type: "string", description: "Optional local file path to save the cleaned image." },
        sync: { type: "boolean", default: true },
      },
    },
  },
  {
    name: "clearpix_remove_background",
    description:
      "Extract portraits, hair, or products into a transparent PNG or custom hex solid background (1 credit). Accepts local `image_path`, `image_url`, or `image_base64`, and optional `save_to_path`.",
    inputSchema: {
      type: "object",
      properties: {
        image_path: { type: "string", description: "Local filesystem path to a JPG/PNG/WebP image (max 15 MB)." },
        image_url: { type: "string", description: "Public HTTP(S) image URL." },
        image_base64: { type: "string", description: "Raw base64 or data-URI image payload." },
        bg_color: { type: "string", default: "transparent", description: "'transparent' or CSS hex like '#FFFFFF'." },
        output_format: { type: "string", enum: ["png", "jpg", "webp"], default: "png" },
        save_to_path: { type: "string", description: "Optional local file path to save the cutout image." },
        sync: { type: "boolean", default: true },
      },
    },
  },
  {
    name: "clearpix_upscale_video",
    description:
      "Upscale AI video (Seedance 2.6, Kling 4.5, Muse, Veo, Runway) or blurry footage to 2K (4 cr/15s) or True 4K (8 cr/15s) keeping original AAC audio. Accepts local `video_path` (multipart upload!) or public `video_url`. Set `wait_for_result=true` and optional `save_to_path` to wait and save the 4K MP4 locally.",
    inputSchema: {
      type: "object",
      properties: {
        video_path: { type: "string", description: "Local filesystem path to an MP4/MOV/WebM video (max 250 MB)." },
        video_url: { type: "string", description: "Public HTTP(S) direct video URL." },
        resolution: { type: "string", enum: ["2k", "4k"], default: "4k" },
        max_seconds: { type: "integer", minimum: 5, maximum: 300, default: 15 },
        wait_for_result: { type: "boolean", default: false, description: "Poll up to 180s until finished." },
        save_to_path: { type: "string", description: "Optional local MP4 path to save the finished video (requires wait_for_result=true)." },
      },
    },
  },
  {
    name: "clearpix_depixelate_video",
    description:
      "Remove square mosaic blocks & macro-blocking from video using multi-frame temporal diffusion with zero flicker (8 cr/15s via API). Accepts local `video_path` or public `video_url`, plus optional `wait_for_result` and `save_to_path`.",
    inputSchema: {
      type: "object",
      properties: {
        video_path: { type: "string", description: "Local filesystem path to an MP4/MOV/WebM video (max 250 MB)." },
        video_url: { type: "string", description: "Public HTTP(S) direct video URL." },
        mode: { type: "string", enum: ["auto", "grid", "block"], default: "auto" },
        max_seconds: { type: "integer", minimum: 5, maximum: 300, default: 15 },
        wait_for_result: { type: "boolean", default: false },
        save_to_path: { type: "string", description: "Optional local MP4 path to save the restored video." },
      },
    },
  },
  {
    name: "clearpix_get_job",
    description:
      "Poll an async ClearPix image or video `job_id` for status, progress, and download `output_url`. Pass optional `save_to_path` to save the finished file locally once `succeeded`. Costs 0 credits.",
    inputSchema: {
      type: "object",
      properties: {
        job_id: { type: "string", description: "Job ID returned by video or async image tools." },
        save_to_path: { type: "string", description: "Optional local file path to save the completed output." },
      },
      required: ["job_id"],
    },
  },
];

function estimateCost(args) {
  const task = String(args.task || "").trim();
  const count = Math.max(1, Math.min(10000, Math.round(Number(args.count ?? 1) || 1)));
  const durationSec = Math.max(1, Math.min(300, Number(args.duration_sec ?? 15) || 15));
  const aiVideoSource = String(args.ai_video_source || "none").trim().toLowerCase();

  let creditsPerUnit = 1;
  let isVideo = false;
  let endpoint = "/api/v1/image/upscale";

  switch (task) {
    case "video_upscale_2k":
      isVideo = true;
      creditsPerUnit = Math.max(1, Math.ceil(durationSec / 15)) * API_COSTS["video/upscale-2k-15s"];
      endpoint = "/api/v1/video/upscale (resolution=2k)";
      break;
    case "video_upscale_4k":
      isVideo = true;
      creditsPerUnit = Math.max(1, Math.ceil(durationSec / 15)) * API_COSTS["video/upscale-4k-15s"];
      endpoint = "/api/v1/video/upscale (resolution=4k)";
      break;
    case "video_depixelate":
      isVideo = true;
      creditsPerUnit = Math.max(1, Math.ceil(durationSec / 15)) * API_COSTS["video/depixelate-15s"];
      endpoint = "/api/v1/video/depixelate";
      break;
    case "image_upscale_2x":
      creditsPerUnit = API_COSTS["image/upscale-2x"];
      endpoint = "/api/v1/image/upscale (scale=2)";
      break;
    case "image_upscale_4k":
      creditsPerUnit = API_COSTS["image/upscale-4x"];
      endpoint = "/api/v1/image/upscale (scale=4)";
      break;
    case "image_depixelate_1x":
      creditsPerUnit = API_COSTS["image/depixelate"];
      endpoint = "/api/v1/image/depixelate (scale=1)";
      break;
    case "image_depixelate_4k":
      creditsPerUnit = API_COSTS["image/depixelate-4x"];
      endpoint = "/api/v1/image/depixelate (scale=4)";
      break;
    case "image_watermark_remove":
      creditsPerUnit = API_COSTS["image/watermark-remove"];
      endpoint = "/api/v1/image/watermark-remove";
      break;
    case "image_background_remove":
      creditsPerUnit = API_COSTS["image/background-remove"];
      endpoint = "/api/v1/image/background-remove";
      break;
    default:
      throw new Error(`Unsupported task "${task}".`);
  }

  const totalCredits = creditsPerUnit * count;
  const totalVideoSeconds = isVideo ? durationSec * count : 0;

  let aiVideoComparison;
  if (isVideo && aiVideoSource !== "none") {
    const refs = {
      seedance_2_6: { label: "Seedance 2.6 Flash 720p ($0.10/s) vs Native 4K ($1.01/s)", draft: 0.1, native4k: 1.01 },
      seedance_2_5: { label: "Seedance 2.5 480p ($0.07/s) vs Native 4K ($0.65/s)", draft: 0.07, native4k: 0.65 },
      kling_4_5: { label: "Kling 4.5 720p Draft ($0.11/s) vs Native High-Tier ($0.52/s)", draft: 0.11, native4k: 0.52 },
    };
    const ref = refs[aiVideoSource];
    if (ref) {
      const nativeUsd = roundUsd(totalVideoSeconds * ref.native4k);
      const draftUsd = roundUsd(totalVideoSeconds * ref.draft);
      const scaleUsd = roundUsd(totalCredits * (59.0 / 5000));
      const starterUsd = roundUsd(totalCredits * (4.9 / 250));
      const combinedBest = roundUsd(draftUsd + scaleUsd);
      const savedUsd = roundUsd(Math.max(0, nativeUsd - combinedBest));
      const savingsPct = nativeUsd > 0 ? Math.round((savedUsd / nativeUsd) * 1000) / 10 : 0;
      aiVideoComparison = {
        benchmark: ref.label,
        total_video_seconds: totalVideoSeconds,
        native_4k_generation_usd: nativeUsd,
        draft_generation_usd: draftUsd,
        clearpix_upscale_api_range_usd: [scaleUsd, starterUsd],
        combined_draft_plus_clearpix_usd: combinedBest,
        estimated_savings_usd: savedUsd,
        estimated_savings_percent: savingsPct,
      };
    }
  }

  return {
    task,
    endpoint,
    count,
    ...(isVideo ? { duration_sec_per_clip: durationSec, total_video_seconds: totalVideoSeconds } : {}),
    credits_per_unit: creditsPerUnit,
    total_credits: totalCredits,
    fits_in_20_free_signup_credits: totalCredits <= 20,
    free_signup_grant_credits: 20,
    api_pack_estimates: API_PACKS.map((p) => ({
      pack: p.name,
      pack_price_usd: p.price_usd,
      pack_credits: p.credits,
      amortized_cost_usd: roundUsd(totalCredits * (p.price_usd / p.credits)),
      units_per_pack: Math.floor(p.credits / creditsPerUnit),
    })),
    web_pack_estimates: WEB_PACKS.map((p) => ({
      pack: p.name,
      pack_price_usd: p.price_usd,
      pack_credits: p.credits,
      amortized_cost_usd: roundUsd(totalCredits * (p.price_usd / p.credits)),
      units_per_pack: Math.floor(p.credits / creditsPerUnit),
    })),
    ...(aiVideoComparison ? { ai_video_4k_savings: aiVideoComparison } : {}),
    get_free_api_key_url: "https://clearpixai.com/api-docs/#mcp",
  };
}

function guessMime(filePath, fallback = "application/octet-stream") {
  const ext = path.extname(filePath || "").toLowerCase();
  const map = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".mp4": "video/mp4",
    ".mov": "video/quicktime",
    ".webm": "video/webm",
    ".mkv": "video/x-matroska",
  };
  return map[ext] || fallback;
}

async function downloadToPath(url, saveToPath, timeoutMs) {
  const absTarget = path.resolve(saveToPath);
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) {
    throw new Error(`Failed to download output (${res.status}) from ${url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  await fs.mkdir(path.dirname(absTarget), { recursive: true });
  await fs.writeFile(absTarget, buf);
  return { saved_to_path: absTarget, saved_bytes: buf.length };
}

async function apiRequest(relPath, { method = "GET", jsonBody, formData } = {}) {
  const { baseUrl, apiKey, timeoutMs } = getConfig();
  if (!apiKey) {
    throw new Error(
      "CLEARPIX_API_KEY is not set. Sign up free at https://clearpixai.com/api-docs/#mcp to claim 20 free starter API credits (cpx_live_...), then configure CLEARPIX_API_KEY in your MCP client."
    );
  }
  const headers = {
    Authorization: `Bearer ${apiKey}`,
    "User-Agent": `${SERVER_NAME}/${SERVER_VERSION}`,
  };
  let body;
  if (formData) {
    body = formData;
  } else if (jsonBody !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(jsonBody);
  }
  const res = await fetch(`${baseUrl}${relPath}`, {
    method,
    headers,
    body,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text.slice(0, 500) };
  }
  return { ok: res.ok, status: res.status, data };
}

async function handleImageTool(action, args) {
  const { timeoutMs } = getConfig();
  let imageBase64 = args.image_base64;
  if (!imageBase64 && args.image_path) {
    const absPath = path.resolve(String(args.image_path));
    const buf = await fs.readFile(absPath);
    if (buf.length > 15 * 1024 * 1024) {
      throw new Error(`Local image exceeds 15 MB limit (${(buf.length / 1048576).toFixed(2)} MB).`);
    }
    const mime = guessMime(absPath, "image/png");
    imageBase64 = `data:${mime};base64,${buf.toString("base64")}`;
  }
  if (!imageBase64 && !args.image_url) {
    throw new Error("Provide one of: image_path (local file), image_url (public HTTPS URL), or image_base64.");
  }

  const payload = {
    ...(args.image_url ? { image_url: String(args.image_url) } : {}),
    ...(imageBase64 ? { image_base64: imageBase64 } : {}),
    ...(args.scale !== undefined ? { scale: Number(args.scale) } : {}),
    ...(args.mode ? { mode: String(args.mode) } : {}),
    ...(args.prompt ? { prompt: String(args.prompt) } : {}),
    ...(args.bg_color ? { bg_color: String(args.bg_color) } : {}),
    ...(args.output_format ? { output_format: String(args.output_format) } : {}),
    sync: args.sync !== false,
  };

  const res = await apiRequest(`/image/${action}`, { method: "POST", jsonBody: payload });
  if (!res.ok) return { isError: true, data: res.data };

  if (args.save_to_path && typeof res.data?.output_url === "string") {
    const saved = await downloadToPath(res.data.output_url, String(args.save_to_path), timeoutMs);
    return { isError: false, data: { ...res.data, ...saved } };
  }
  return { isError: false, data: res.data };
}

async function handleVideoTool(action, args) {
  const { timeoutMs } = getConfig();
  let res;

  if (args.video_path) {
    const absPath = path.resolve(String(args.video_path));
    const buf = await fs.readFile(absPath);
    if (buf.length > 250 * 1024 * 1024) {
      throw new Error(`Local video exceeds 250 MB limit (${(buf.length / 1048576).toFixed(1)} MB).`);
    }
    const form = new FormData();
    const mime = guessMime(absPath, "video/mp4");
    form.append("video", new Blob([buf], { type: mime }), path.basename(absPath));
    if (action === "upscale") form.append("resolution", String(args.resolution || "4k"));
    if (action === "depixelate") form.append("mode", String(args.mode || "auto"));
    form.append("max_seconds", String(Number(args.max_seconds ?? 15)));
    res = await apiRequest(`/video/${action}`, { method: "POST", formData: form });
  } else if (args.video_url) {
    const payload = {
      video_url: String(args.video_url),
      ...(action === "upscale" ? { resolution: String(args.resolution || "4k") } : {}),
      ...(action === "depixelate" ? { mode: String(args.mode || "auto") } : {}),
      max_seconds: Number(args.max_seconds ?? 15),
    };
    res = await apiRequest(`/video/${action}`, { method: "POST", jsonBody: payload });
  } else {
    throw new Error("Provide either `video_path` (local MP4/MOV/WebM file) or `video_url` (public HTTPS URL).");
  }

  if (!res.ok) return { isError: true, data: res.data };

  const jobId = res.data?.job_id;
  if (args.wait_for_result === true && typeof jobId === "string") {
    const deadline = Date.now() + 180_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 4000));
      const poll = await apiRequest(`/jobs/${encodeURIComponent(jobId)}`, { method: "GET" });
      if (!poll.ok) continue;
      if (poll.data?.status === "succeeded") {
        if (args.save_to_path && typeof poll.data.output_url === "string") {
          const saved = await downloadToPath(poll.data.output_url, String(args.save_to_path), timeoutMs);
          return { isError: false, data: { ...poll.data, ...saved } };
        }
        return { isError: false, data: poll.data };
      }
      if (poll.data?.status === "failed") {
        return { isError: true, data: poll.data };
      }
    }
    return {
      isError: false,
      data: {
        ...res.data,
        note: "Video is still rendering after 180s. Call clearpix_get_job with this job_id (and optional save_to_path) to finish downloading.",
      },
    };
  }

  return { isError: false, data: res.data };
}

async function callTool(name, args = {}) {
  try {
    if (name === "clearpix_estimate_cost") {
      return { content: [{ type: "text", text: JSON.stringify(estimateCost(args), null, 2) }], isError: false };
    }
    if (name === "clearpix_get_account") {
      const res = await apiRequest("/account", { method: "GET" });
      return { content: [{ type: "text", text: JSON.stringify(res.data, null, 2) }], isError: !res.ok };
    }
    if (name === "clearpix_upscale_image") {
      const r = await handleImageTool("upscale", args);
      return { content: [{ type: "text", text: JSON.stringify(r.data, null, 2) }], isError: r.isError };
    }
    if (name === "clearpix_depixelate_image") {
      const r = await handleImageTool("depixelate", args);
      return { content: [{ type: "text", text: JSON.stringify(r.data, null, 2) }], isError: r.isError };
    }
    if (name === "clearpix_remove_watermark") {
      const r = await handleImageTool("watermark-remove", args);
      return { content: [{ type: "text", text: JSON.stringify(r.data, null, 2) }], isError: r.isError };
    }
    if (name === "clearpix_remove_background") {
      const r = await handleImageTool("background-remove", args);
      return { content: [{ type: "text", text: JSON.stringify(r.data, null, 2) }], isError: r.isError };
    }
    if (name === "clearpix_upscale_video") {
      const r = await handleVideoTool("upscale", args);
      return { content: [{ type: "text", text: JSON.stringify(r.data, null, 2) }], isError: r.isError };
    }
    if (name === "clearpix_depixelate_video") {
      const r = await handleVideoTool("depixelate", args);
      return { content: [{ type: "text", text: JSON.stringify(r.data, null, 2) }], isError: r.isError };
    }
    if (name === "clearpix_get_job") {
      const jobId = String(args.job_id || "").trim();
      if (!jobId) throw new Error("job_id is required");
      const res = await apiRequest(`/jobs/${encodeURIComponent(jobId)}`, { method: "GET" });
      if (res.ok && res.data?.status === "succeeded" && args.save_to_path && typeof res.data.output_url === "string") {
        const saved = await downloadToPath(res.data.output_url, String(args.save_to_path), getConfig().timeoutMs);
        return { content: [{ type: "text", text: JSON.stringify({ ...res.data, ...saved }, null, 2) }], isError: false };
      }
      return { content: [{ type: "text", text: JSON.stringify(res.data, null, 2) }], isError: !res.ok };
    }
    return { content: [{ type: "text", text: JSON.stringify({ error: `Unknown tool: ${name}` }) }], isError: true };
  } catch (err) {
    return {
      content: [{ type: "text", text: JSON.stringify({ error: err instanceof Error ? err.message : String(err) }, null, 2) }],
      isError: true,
    };
  }
}

function send(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

async function handleMessage(msg) {
  const { id, method, params } = msg || {};
  if (method === "notifications/initialized" || method === "notifications/cancelled") return;

  if (method === "initialize") {
    const requested = typeof params?.protocolVersion === "string" ? params.protocolVersion : "";
    const negotiated = SUPPORTED_PROTOCOLS.includes(requested) ? requested : DEFAULT_PROTOCOL;
    send({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: negotiated,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
        instructions:
          "ClearPix AI MCP Server (Local Stdio): Supports local file upload (image_path / video_path) and local save (save_to_path) for 4K image/video upscaling, natural depixelate, watermark removal, and background removal. Call clearpix_estimate_cost offline with no key, or set CLEARPIX_API_KEY (20 free starter credits at https://clearpixai.com/api-docs/#mcp).",
      },
    });
    return;
  }

  if (method === "ping") {
    send({ jsonrpc: "2.0", id, result: {} });
    return;
  }

  if (method === "tools/list") {
    send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
    return;
  }

  if (method === "tools/call") {
    const name = typeof params?.name === "string" ? params.name : "";
    const args = params?.arguments && typeof params.arguments === "object" ? params.arguments : {};
    if (!name) {
      send({ jsonrpc: "2.0", id, error: { code: -32602, message: "Missing tool name" } });
      return;
    }
    const result = await callTool(name, args);
    send({ jsonrpc: "2.0", id, result });
    return;
  }

  if (method === "resources/list") {
    send({ jsonrpc: "2.0", id, result: { resources: [] } });
    return;
  }

  if (method === "prompts/list") {
    send({ jsonrpc: "2.0", id, result: { prompts: [] } });
    return;
  }

  if (id !== undefined) {
    send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const msg = JSON.parse(trimmed);
    void handleMessage(msg);
  } catch {
    send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
  }
});
