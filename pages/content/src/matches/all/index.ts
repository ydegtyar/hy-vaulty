const isHyperliquidVaults = () =>
  window.location.hostname === "app.hyperliquid.xyz" &&
  window.location.pathname.startsWith("/vaults");

if (isHyperliquidVaults()) {
  console.log("[CEB] Hyperliquid vault UI mounted via content-ui");
}
