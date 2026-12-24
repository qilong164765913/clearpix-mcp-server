[![ClearPix AI MCP Connector on Glama](https://glama.ai/mcp/connectors/com.clearpixai/clearpix/badges/score.svg)](https://glama.ai/mcp/connectors/com.clearpixai/clearpix)

# ClearPix AI MCP Server (`clearpix-mcp-server`)

**Official Model Context Protocol (MCP) server for [ClearPix AI](https://clearpixai.com/)** — lets **Claude Code, Cursor, Antigravity, Windsurf, VS Code Copilot, Codex, OpenClaw, and Claude Desktop** upscale blurry photos & AI videos (Seedance 2.6 / Kling 4.5 / Veo / Runway → True 4K, saving up to **89%** vs native 4K), naturally depixelate images & videos, remove watermarks/logos/text, and cut out hair-level transparent PNGs with **zero subscription** and **20 free starter API credits**.

- **Zero-Install Remote HTTP MCP:** `https://clearpixai.com/api/mcp`
- **One-Prompt AI Setup Skill:** https://clearpixai.com/mcp-skill.md
- **Developer API Docs & Key Console (+20 Free Credits):** https://clearpixai.com/api-docs/#mcp
- **OpenAPI 3.1 Spec:** https://clearpixai.com/openapi.json
- **Runtime:** Node.js >= 18 (**zero external npm dependencies**) · **License:** MIT

---

## Option 1 — Paste One Prompt Into Your AI (10-Second Setup)

Grab your free `cpx_live_...` key (`20` free API credits, no card required) at https://clearpixai.com/api-docs/#mcp, then send this prompt directly to **Claude Code, Cursor, Antigravity, Windsurf, Codex, or OpenClaw**:

```text
Connect ClearPix AI MCP (4K image/video upscaling, depixelate, watermark & background removal) by following https://clearpixai.com/mcp-skill.md — use my API key: cpx_live_YOUR_API_KEY
After configuring it, call clearpix_get_account to confirm my free API credit balance and let me know you're ready!
```

---

## Option 2 — Zero-Install Remote Streamable HTTP MCP (No Node.js Needed)

### Claude Code 1-Line Install
```bash
claude mcp add --transport http clearpix https://clearpixai.com/api/mcp \
  --header "Authorization: Bearer cpx_live_YOUR_API_KEY"
```

### Cursor / Antigravity / Windsurf / VS Code (`mcp.json`)
```json
{
  "mcpServers": {
    "clearpix": {
      "url": "https://clearpixai.com/api/mcp",
      "headers": {
        "Authorization": "Bearer cpx_live_YOUR_API_KEY"
      }
    }
  }
}
```

---

## Option 3 — Local-File Stdio MCP via GitHub (Reads & Saves Local PNG/JPG/MP4!)

Best when you want your AI agent to read local files directly from disk (`image_path: "./old_photo.jpg"`, `video_path: "./seedance_720p.mp4"`) and save restored 4K outputs directly to `save_to_path`:

```json
{
  "mcpServers": {
    "clearpix": {
      "command": "npx",
      "args": ["-y", "github:qilong164765913/clearpix-mcp-server"],
      "env": {
        "CLEARPIX_API_KEY": "cpx_live_YOUR_API_KEY"
      }
    }
  }
}
```

### Claude Code 1-Line Install (Local Stdio)
```bash
claude mcp add clearpix \
  -e CLEARPIX_API_KEY=cpx_live_YOUR_API_KEY \
  -- npx -y github:qilong164765913/clearpix-mcp-server
```

> **Offline Cost Calculator:** `clearpix_estimate_cost` works completely offline with **no API key and 0 credits**, letting agents compute exact Seedance 2.6 / Kling 4.5 4K savings before spending a single credit.

---

## Available MCP Tools (9) & Verified Credits

| Tool | Endpoint | Purpose | Credit Cost |
| :--- | :--- | :--- | :---: |
| `clearpix_estimate_cost` | *(Offline)* | Exact credit/USD math + Seedance 2.6 / Kling 89% savings calc | **0 cr (no key)** |
| `clearpix_get_account` | `GET /api/v1/account` | Check independent API wallet balance, keys & limits | **0 cr** |
| `clearpix_upscale_image` | `POST /api/v1/image/upscale` | 2× HD (`1 cr`) or 4× True 4K (`3 cr`) image super-resolution | **1–3 cr** |
| `clearpix_depixelate_image` | `POST /api/v1/image/depixelate` | Natural mosaic removal keeping 1× size (`1 cr`) or 4× (`3 cr`) | **1–3 cr** |
| `clearpix_remove_watermark` | `POST /api/v1/image/watermark-remove` | Clean semantic watermark, logo, text & date-stamp removal | **1 cr** |
| `clearpix_remove_background` | `POST /api/v1/image/background-remove` | Hair-level transparent PNG or solid-color background removal | **1 cr** |
| `clearpix_upscale_video` | `POST /api/v1/video/upscale` | Upscale AI/blurry clips to 2K (`4 cr/15s`) or True 4K (`8 cr/15s`) + AAC audio | **4–8 cr/15s** |
| `clearpix_depixelate_video` | `POST /api/v1/video/depixelate` | Flicker-free multi-frame temporal video mosaic removal | **8 cr/15s** |
| `clearpix_get_job` | `GET /api/v1/jobs/{job_id}` | Poll async video/image job status, progress & `output_url` | **0 cr** |

### Commercial API Packs (Independent Wallet · 1-Year Validity · Never Auto-Renews)

| Pack | Price | Credits | Approx. Seedance 2.6 15s→2K / →4K |
| :--- | :---: | :---: | :---: |
| **Free Signup Grant** | `$0` | `20` | `5×` 2K / `2×` 4K (or `20` HD images) |
| **API Starter** | `$4.90` | `250` | `62×` 2K / `31×` 4K |
| **API Growth** | `$19.00` | `1,300` | `325×` 2K / `162×` 4K |
| **API Scale** | `$59.00` | `5,000` | `1,250×` 2K / `625×` 4K |

---

## Privacy, Auto-Refund & Brand Disambiguation

- **Auto-Refund**: Any failed GPU inference automatically restores API credits to your wallet.
- **24h Auto-Delete & Zero Training**: Uploaded media and generated outputs are encrypted over TLS, auto-deleted within 24 hours, and never used for AI model training. Zero output watermarks.
- **Disambiguation**: ClearPix AI (`clearpixai.com`, `support@clearpixai.com`) is not affiliated with `clearpix.org` or any mobile app named ClearPix.

---

## Local Verification

```bash
npm test
```
