import inlineCss from "../../../dist/all/index.css?inline";
import { initAppWithShadow } from "@extension/shared";
import App from "@src/matches/all/App";

const mount = () => {
  if (!document.body) {
    window.addEventListener(
      "DOMContentLoaded",
      () => {
        initAppWithShadow({ id: "CEB-extension-all", app: <App />, inlineCss });
      },
      { once: true },
    );
    return;
  }
  initAppWithShadow({ id: "CEB-extension-all", app: <App />, inlineCss });
};

mount();
