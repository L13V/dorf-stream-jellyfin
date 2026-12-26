# Dorf-Stream for Jellyfin

A new interface for Jellyfin's web app, installed as a plugin. For Jellyfin 10.11 (tested on 10.11.11) and Jellyfin 12 (tested on 12.4). Jellyfin picks the right file by itself.

## Install
1. Dashboard > Plugins > Manage Repositories > New Repository
2. URL: `https://raw.githubusercontent.com/L13V/dorf-stream-jellyfin/main/manifest.json`
3. Install **Dorf-Stream** from the plugin list and restart Jellyfin.

Requests need the Jellyfin Enhanced plugin with Seerr set up. The settings page of Dorf-Stream says whether that works.

Turn it off for everyone in the plugin's settings, or for one tab with "Classic look" in the account menu. It changes none of Jellyfin's own files.

## Build
In `source/app`: `npm install`, then `npx vite build web`. In `source/plugin/DorfStream`: `dotnet build -c Release` (.NET 9) for Jellyfin 10.11, or `dotnet build -c Release -p:JellyfinVersion=12.0.0` (.NET 10) for Jellyfin 12.

## Licence
GPL-3.0-only, because it builds on Jellyfin's GPL-3.0 libraries. Includes React, TanStack Query, React Router (MIT), Lucide (ISC), and the fonts Hanken Grotesk and Archivo (SIL OFL 1.1). See `THIRD-PARTY.txt`.
