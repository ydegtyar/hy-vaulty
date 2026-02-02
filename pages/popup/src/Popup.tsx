import "@src/Popup.css";
import {
  useStorage,
  withErrorBoundary,
  withSuspense,
} from "@extension/shared";
import { exampleThemeStorage } from "@extension/storage";
import { cn, ErrorDisplay, LoadingSpinner } from "@extension/ui";

const Popup = () => {
  const { isLight } = useStorage(exampleThemeStorage);

  return (
    <div className={cn("App", isLight ? "bg-slate-50" : "bg-gray-800")}>
      <header
        className={cn(
          "App-header",
          isLight ? "text-gray-900" : "text-gray-100",
        )}
      >
        <div className="popup-hero">
          <div className="popup-title">Hy Vaulty</div>
          <div className="popup-tagline">
            Neon-grade vault intelligence for Hyperliquid
          </div>
        </div>
        <div className="popup-body">
          <p>
            Tag vaults as <strong>Good</strong>, <strong>Bad</strong>, or{" "}
            <strong>No deposit</strong>. Filter by TVL, APR, and age to surface
            the cleanest opportunities.
          </p>
          <p>
            The panel is always-on, remembers your layout, and keeps pagination
            pinned to 50 for rapid scanning.
          </p>
          <div className="popup-pill">Built for app.hyperliquid.xyz/vaults</div>
        </div>
      </header>
    </div>
  );
};

export default withErrorBoundary(
  withSuspense(Popup, <LoadingSpinner />),
  ErrorDisplay,
);
