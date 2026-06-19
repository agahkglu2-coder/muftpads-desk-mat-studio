# Muftpads Desk Mat Studio

Windows Electron application for the complete desk mat production workflow:

1. Collect competitor listing data through Etsy Open API v3.
2. Create an original market brief and a copyright-safe ChatGPT image prompt with Claude.
3. Import and validate flat print artwork against a production profile.
4. Render selected PSD mockups through desktop Photoshop.
5. Generate and validate Etsy SEO using the ported Otolist engine.
6. Review title, 13 tags, description, variations and compliance evidence.
7. Create an idempotent Etsy draft with inventory and ordered images.

The source projects at `C:\Users\pc\Desktop\mokcup` and `C:\Users\pc\Desktop\otolist` are not modified.

## Requirements

- Windows
- Node.js 24+
- Python 3.12+
- Adobe Photoshop 2025/2026 desktop
- Etsy Open API application
- Anthropic API key

## Install and run

```powershell
npm.cmd install
python -m pip install -r requirements.txt
npm.cmd run dev
```

## Initial configuration

Open the Configuration panel and set:

- Anthropic API key
- Etsy API keystring
- Etsy shared secret
- An HTTPS callback URL you control and have registered in the Etsy app
- Mockup output folder
- Etsy shop ID
- Etsy taxonomy ID for the selected mouse-pad category
- Shipping profile ID
- Size property ID
- Production width and height

Etsy requires an exact HTTPS callback URL. Register your own URL in the Etsy application, then enter the same value in Desk Mat Studio. For example:

```text
https://agahkglu2-coder.github.io/muftpads-desk-mat-studio/etsy-callback.html
```

After Etsy approval, the browser redirects to that URL with `code` and `state` query parameters. Copy the complete browser URL into the application's **OAuth callback URL from browser** field and click **Complete**. The registered URL and configured URL must match exactly, including path and trailing slash.

Secrets are encrypted with Electron `safeStorage`. SQLite data and tokens are stored in Electron's per-user application data directory, not in this repository.

## Mockup safety

- PSDs and designs are copied into temporary ASCII-only paths before Photoshop receives them.
- Main PSD documents are closed with `DONOTSAVECHANGES`.
- Linked smart object targets are blocked. Embed the target layer before using that template.
- Nested embedded smart objects use the proven cover-fit fallback from Mokcup Batch Studio.

## SEO rules retained from Otolist

- Muftpads product facts: `100% Neoprene`, `3mm thickness`, micro-fiber surface, non-slip rubber base and stitched edges.
- Exactly 13 unique tags, each no more than 20 characters.
- Structured Claude outputs plus deterministic repair and unsupported-claim checks.
- Visual/IP evidence remains separate from default safe listing copy.
- Market-evidence score is not awarded to AI-estimated demand.

## Verification

```powershell
npm.cmd test
npm.cmd run check:python
npm.cmd run build
```

`npm test` runs the Mokcup/desktop integration suite with Vitest and the original Otolist SEO suite with Node's test runner.

## Important behavior

- V1 creates Etsy listings in draft state only.
- A product must pass final approval before upload.
- A stored Etsy listing ID is reused on retry; the app will not intentionally create a duplicate draft.
- Etsy fields unavailable through Open API remain part of the final manual checklist in Etsy Shop Manager.
- No Etsy page scraping or automated browser pagination is used.
