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

## Deploy the app and ICMP server on Vercel

The `Dockerfile.vercel` packages the Vite PWA and Express API into one Vercel Container Runtime deployment. The container installs Linux `ping` and grants it the `CAP_NET_RAW` capability required for ICMP. Vercel's Container Runtime is currently in beta; the deployment must be checked with a real ping because the runtime or network may still deny outbound ICMP.

Deploy this repository to Vercel from GitHub as usual. The project is configured to select the Container Runtime instead of serving only the static `dist` directory. No `VITE_API_BASE_URL` is needed when the frontend and API share the deployment origin. After deployment, check `https://YOUR-APP.vercel.app/api/ping/capability` and run a test from the deployed site on the target device.

If the capability endpoint reports `"available": false`, or real requests report that ICMP is restricted, the Vercel runtime does not permit ICMP in that environment. In that case, run the Express API on a Linux VPS that permits outbound ICMP, expose it over HTTPS, set `VITE_API_BASE_URL` to that API origin in Vercel, and set `CORS_ALLOWED_ORIGINS` on the API server to the exact Vercel site origin.

Supabase is not needed for this ICMP service. Once the frontend is publicly deployed, use its HTTPS URL to create a QR code for your phone; a QR code pointing to `localhost` or a private Wi-Fi address will not work outside that network.
