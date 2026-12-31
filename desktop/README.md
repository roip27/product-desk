# Product Desk – desktop program

A Windows program for adding and updating store products by SKU. It runs on the user's own computer and connects to the store portal from there.

- `src/main.js` – the only part that talks to the portal. Login details are saved encrypted on the computer.
- `src/web/` – the screens (same design as the web version).
- `scripts/build-win.sh` – builds `dist/ProductDesk-Setup.exe` on Linux. It needs `src/config.json` with the portal and store addresses, which is not kept in this repository.
- `test/` – a fake portal for testing locally.

Download: https://github.com/roip27/product-desk/releases/latest/download/ProductDesk-Setup.exe
