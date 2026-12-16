# Excalidraw assets

Self-hosted Latin fonts for the sketch editor (`window.EXCALIDRAW_ASSET_PATH`
points here), copied from `@excalidraw/excalidraw` `dist/prod/fonts`. The page
CSP does not allow the public CDN Excalidraw would otherwise fall back to.

File names carry a content hash, so they must match the pinned package version
(`@excalidraw/excalidraw` is pinned exactly in `package.json`). When upgrading,
re-copy the folders below from `node_modules/@excalidraw/excalidraw/dist/prod/fonts`:
`Excalifont`, `Virgil`, `Nunito`, `Liberation`, `Cascadia`, `ComicShanns`, `Lilita`.

The CJK fallback font (`Xiaolai`, ~13 MB) is left out on purpose: CJK text uses
the viewer's system font.
