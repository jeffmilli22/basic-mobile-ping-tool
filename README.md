<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/ba2ad07a-0e54-4bb9-9bf3-8e113d645da7

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## ICMP ping requirements

The Express server uses the host's native ping utility to send real ICMP echo requests. Windows uses `ping.exe`; the Linux deployment expects `/usr/bin/ping`. The server process and its host network must permit outbound ICMP. Some serverless platforms, containers, and corporate networks block ICMP; in those environments the app reports that ICMP is unavailable rather than silently switching to a TCP check.

## Install on mobile

This project is an installable Progressive Web App (PWA), not a native App Store package. Deploy the frontend over HTTPS, then open its Vercel URL on your phone. On Android, use the browser's Install app option; on iPhone or iPad, open the URL in Safari and select Share > Add to Home Screen. The interface shell is cached for reopening offline, but ping tests still require a network connection.

## Deploy the Vercel frontend and ICMP server

Vercel serves the static PWA; it does not run this app's native ICMP process. Run the Express server on a separate Linux VPS that has `/usr/bin/ping` and permits outbound ICMP. Put the API server behind HTTPS (for example, `https://ping-api.example.com`).

1. Deploy this project to Vercel using the included `vercel.json`.
2. In Vercel project settings, set `VITE_API_BASE_URL` to the ping server's HTTPS origin only (for example, `https://ping-api.example.com`, without `/api`), then redeploy.
3. On the ping server, set `NODE_ENV=production`, `PORT` to the port used by your reverse proxy, and `CORS_ALLOWED_ORIGINS` to the exact Vercel origin (for example, `https://my-ping-app.vercel.app`). Multiple origins may be comma-separated.
4. Confirm `https://ping-api.example.com/api/ping/capability` reports `"available": true`, and that the Vercel page can run a test.

Supabase is not needed for this ICMP service. Once the frontend is publicly deployed, use its HTTPS URL to create a QR code for your phone; a QR code pointing to `localhost` or a private Wi-Fi address will not work outside that network.
