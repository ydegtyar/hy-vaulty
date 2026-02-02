import {
  clearTagsFromStore,
  defaultSettings,
  deleteTagFromStore,
  loadAllTagsFromStore,
  loadSettings,
  saveSettings,
  saveTagToStore,
} from "@src/matches/all/store";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type {
  VaultRecord,
  VaultSettings,
  VaultTag,
} from "@src/matches/all/store";
import type { MouseEvent as ReactMouseEvent } from "react";

type Props = Record<string, never>;

type RowData = {
  title: string;
  address: string;
  apr: string;
  tvl: string;
  ageDays?: number | null;
};

type RowHandle = {
  row: HTMLTableRowElement;
  data: RowData;
  controlCell: HTMLTableCellElement;
};

type DetailPickerState = {
  target: HTMLElement;
  address: string;
  top: number;
  left: number;
};

type LeaderDialogState = {
  address: string;
  target?: HTMLElement;
};

const PANEL_ID = "hl-vault-panel";
const SETUP_CLASS = "hl-vault-setup-mode";
const ROW_CLASS = "hl-vault-row";
const TAG_BADGE_CLASS = "hl-tag-badge";
const CONTROL_CELL_CLASS = "hl-vault-controls";
const DETAIL_PICKER_CLASS = "hl-detail-tag-picker";
const DETAIL_BADGE_CLASS = "hl-detail-badge";
const DETAIL_TARGET_CLASS = "hl-detail-tag-target";
const TAG_SELECT_CLASS = "hl-tag-select";
const LEADER_DIALOG_CLASS = "hl-leader-dialog";

const isHyperliquidVaults = () =>
  window.location.hostname === "app.hyperliquid.xyz" &&
  window.location.pathname.startsWith("/vaults");
const isVaultDetailPage = () =>
  /^\/vaults\/0x[a-fA-F0-9]{6,}/.test(window.location.pathname);

const extractAddressFromText = (text: string | null | undefined) => {
  if (!text) return null;
  const matches = text.match(/0x[a-fA-F0-9]{6,}/g);
  if (!matches || matches.length === 0) return null;
  const full = matches.find((match) => match.length >= 42);
  return full ?? matches[0];
};

const parseRowData = (row: HTMLTableRowElement): RowData | null => {
  const cells = Array.from(row.querySelectorAll("td"));
  if (cells.length < 4) {
    return null;
  }
  const title = cells[0]?.textContent?.trim() ?? "";
  const address = cells[1]?.textContent?.trim() ?? "";
  const apr = cells[2]?.textContent?.trim() ?? "";
  const tvl = cells[3]?.textContent?.trim() ?? "";
  const ageText = cells[5]?.textContent?.trim() ?? "";
  const ageDays = parseNumber(ageText);

  if (!address || !address.includes("0x")) {
    return null;
  }

  return { title, address, apr, tvl, ageDays };
};

const parseNumber = (value: string) => {
  const normalized = value.replace(/[$,%\s]/g, "").replace(/,/g, "");
  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : null;
};

const extractFullAddressFromText = (text: string) => {
  const match = text.match(/0x[a-fA-F0-9]{40}/);
  return match ? match[0] : null;
};

const formatAddress = (address: string) => {
  if (!address.startsWith("0x")) return address;
  if (address.length <= 10) return address;
  const start = address.slice(0, 6);
  const end = address.slice(-4);
  return `${start}...${end}`;
};

const findVaultRows = (tableIndex: number | null) => {
  if (typeof tableIndex === "number") {
    const tables = Array.from(document.querySelectorAll("table"));
    const table = tables[tableIndex];
    if (table) {
      const rows = Array.from(table.querySelectorAll("tbody tr"));
      if (rows.length > 0) {
        return rows as HTMLTableRowElement[];
      }
    }
  }

  const rows = Array.from(document.querySelectorAll("tr"));
  return rows.filter((row) => {
    const rowEl = row as HTMLTableRowElement;
    const data = parseRowData(rowEl);
    return Boolean(data);
  }) as HTMLTableRowElement[];
};

const updateBadge = (row: HTMLTableRowElement) => {
  const cells = Array.from(row.querySelectorAll("td"));
  if (!cells[0]) return;
  const firstCell = cells[0];
  const badge = firstCell.querySelector(
    `.${TAG_BADGE_CLASS}`,
  ) as HTMLSpanElement | null;
  if (badge) {
    badge.remove();
  }
};

const applyTagStyles = (row: HTMLTableRowElement, tag: VaultTag | null) => {
  row.classList.remove("hl-tag-good", "hl-tag-bad", "hl-tag-blocked");
  if (tag) {
    row.classList.add(`hl-tag-${tag}`);
  }
  updateBadge(row);
};

const shouldHideRow = (
  tag: VaultTag | null,
  filters: VaultSettings["tagFilters"],
  minTvl: number | null | undefined,
  minApr: number | null | undefined,
  minAgeDays: number | null | undefined,
  rowData?: RowData,
) => {
  if (tag && filters && !filters[tag]) {
    return true;
  }
  if (rowData) {
    const tvlValue = parseNumber(rowData.tvl);
    const aprValue = parseNumber(rowData.apr);
    if (
      minTvl !== null &&
      minTvl !== undefined &&
      tvlValue !== null &&
      tvlValue < minTvl
    ) {
      return true;
    }
    if (
      minApr !== null &&
      minApr !== undefined &&
      aprValue !== null &&
      aprValue < minApr
    ) {
      return true;
    }
    if (
      minAgeDays !== null &&
      minAgeDays !== undefined &&
      rowData.ageDays !== null &&
      rowData.ageDays !== undefined
    ) {
      if (rowData.ageDays < minAgeDays) {
        return true;
      }
    }
  }
  return false;
};

const updateVisibility = (row: HTMLTableRowElement, hidden: boolean) => {
  if (hidden) {
    row.classList.add("hl-vault-hidden");
    return;
  }
  row.classList.remove("hl-vault-hidden");
};

const getDetailTitle = () => {
  const heading = document.querySelector("h1, h2, h3");
  return heading?.textContent?.trim() || document.title || "Hyperliquid Vault";
};

const ensureDetailBadge = (target: HTMLElement, tag: VaultTag | null) => {
  let badge = target.querySelector(
    `.${DETAIL_BADGE_CLASS}`,
  ) as HTMLSpanElement | null;
  if (!tag) {
    if (badge) badge.remove();
    target.classList.remove(DETAIL_TARGET_CLASS);
    return;
  }
  if (!badge) {
    badge = document.createElement("span");
    badge.className = DETAIL_BADGE_CLASS;
    target.appendChild(badge);
  }
  badge.textContent = tag === "blocked" ? "NO DEPOSIT" : tag.toUpperCase();
  badge.dataset.tag = tag;
  target.classList.add(DETAIL_TARGET_CLASS);
};

const ensurePagination = () => {
  const selects = Array.from(document.querySelectorAll("select"));
  for (const select of selects) {
    const option = Array.from(select.options).find((item) =>
      item.textContent?.includes("50"),
    );
    if (option && select.value !== option.value) {
      select.value = option.value;
      select.dispatchEvent(new Event("input", { bubbles: true }));
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }

  const buttons = Array.from(document.querySelectorAll("button"));
  const button50 = buttons.find(
    (button) => button.textContent?.trim() === "50",
  );
  if (button50 && button50.getAttribute("aria-pressed") !== "true") {
    button50.click();
  }
};

type RowTagSelectProps = {
  rowHandle: RowHandle;
  currentTag: VaultTag | null;
  onChange: (rowData: RowData, nextTag: string) => void;
};

const RowTagSelect = ({ rowHandle, currentTag, onChange }: RowTagSelectProps) =>
  createPortal(
    <select
      className={TAG_SELECT_CLASS}
      aria-label="Vault tag"
      value={currentTag ?? ""}
      onClick={(event) => event.stopPropagation()}
      onChange={(event) => {
        event.stopPropagation();
        onChange(rowHandle.data, event.target.value);
      }}
    >
      <option value="">No tag</option>
      <option value="good">Good</option>
      <option value="bad">Bad</option>
      <option value="blocked">No deposit</option>
    </select>,
    rowHandle.controlCell,
  );

const App = (_props: Props) => {
  const [settings, setSettings] = useState<VaultSettings>(defaultSettings);
  const [rows, setRows] = useState<RowHandle[]>([]);
  const [hiddenCount, setHiddenCount] = useState(0);
  const [tagVersion, setTagVersion] = useState(0);
  const [detailPicker, setDetailPicker] = useState<DetailPickerState | null>(
    null,
  );
  const [leaderDialog, setLeaderDialog] = useState<LeaderDialogState | null>(
    null,
  );
  const [leaderInput, setLeaderInput] = useState("");
  const [panelPosition, setPanelPosition] = useState(
    () => settings.panelPosition ?? { top: 16, right: 16 },
  );
  const [isActive, setIsActive] = useState(() => isHyperliquidVaults());
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const leaderDialogRef = useRef<HTMLDivElement | null>(null);
  const tagCacheRef = useRef(new Map<string, VaultRecord>());
  const panelPositionRef = useRef(panelPosition);

  useEffect(() => {
    panelPositionRef.current = panelPosition;
  }, [panelPosition]);

  const updateSettings = useCallback(
    (updater: (prev: VaultSettings) => VaultSettings) => {
      setSettings((prev) => {
        const next = updater(prev);
        void saveSettings(next);
        return next;
      });
    },
    [],
  );

  const loadAllTags = useCallback(async () => {
    const records = await loadAllTagsFromStore();
    const cache = new Map<string, VaultRecord>();
    records.forEach((record: VaultRecord) => {
      if (record?.id) {
        cache.set(record.id, record);
      }
    });
    tagCacheRef.current = cache;
    setTagVersion((value) => value + 1);
  }, []);

  const saveTag = useCallback(async (record: VaultRecord) => {
    await saveTagToStore(record);
    tagCacheRef.current.set(record.id, record);
    setTagVersion((value) => value + 1);
  }, []);

  const deleteTag = useCallback(async (id: string) => {
    await deleteTagFromStore(id);
    tagCacheRef.current.delete(id);
    setTagVersion((value) => value + 1);
  }, []);

  const clearTags = useCallback(async () => {
    await clearTagsFromStore();
    tagCacheRef.current.clear();
    setTagVersion((value) => value + 1);
  }, []);

  const scanRows = useCallback(() => {
    if (!isHyperliquidVaults()) return;
    const list = findVaultRows(settings.tableIndex);
    const nextHandles: RowHandle[] = [];

    let nextHidden = 0;
    list.forEach((row) => {
      const data = parseRowData(row);
      if (!data) return;
      row.classList.add(ROW_CLASS);

      let controlCell = row.querySelector(
        `.${CONTROL_CELL_CLASS}`,
      ) as HTMLTableCellElement | null;
      if (!controlCell) {
        controlCell = document.createElement("td");
        controlCell.className = CONTROL_CELL_CLASS;
        row.appendChild(controlCell);
      }

      const cached = tagCacheRef.current.get(data.address);
      applyTagStyles(row, cached?.tag ?? null);
      const isHidden = shouldHideRow(
        cached?.tag ?? null,
        settings.tagFilters,
        settings.minTvl,
        settings.minApr,
        settings.minAgeDays,
        data,
      );
      updateVisibility(row, isHidden);
      if (isHidden) {
        nextHidden += 1;
      }

      nextHandles.push({ row, data, controlCell });
    });

    setRows(nextHandles);
    setHiddenCount(nextHidden);
  }, [
    settings.minAgeDays,
    settings.minApr,
    settings.minTvl,
    settings.tableIndex,
    settings.tagFilters,
  ]);

  const handleRowTagChange = useCallback(
    async (rowData: RowData, nextValue: string) => {
      if (!rowData) return;
      const id = rowData.address;
      if (!nextValue) {
        await deleteTag(id);
        return;
      }
      const record: VaultRecord = {
        id,
        tag: nextValue as VaultTag,
        title: rowData.title,
        address: rowData.address,
        apr: rowData.apr,
        tvl: rowData.tvl,
        updatedAt: Date.now(),
      };
      await saveTag(record);
    },
    [deleteTag, saveTag],
  );

  const handleDetailTagChange = useCallback(
    async (address: string, target: HTMLElement, nextValue: string) => {
      if (!nextValue) {
        await deleteTag(address);
        ensureDetailBadge(target, null);
        setDetailPicker(null);
        return;
      }
      const record: VaultRecord = {
        id: address,
        tag: nextValue as VaultTag,
        title: getDetailTitle(),
        address,
        apr: "",
        tvl: "",
        updatedAt: Date.now(),
      };
      await saveTag(record);
      ensureDetailBadge(target, record.tag);
      setDetailPicker(null);
    },
    [deleteTag, saveTag],
  );

  const handleLeaderTagChange = useCallback(
    async (
      address: string,
      target: HTMLElement | undefined,
      tag: VaultTag | null,
    ) => {
      const shortened = formatAddress(address);
      console.log("[VaultTags] tag leader", shortened, tag);
      if (!tag) {
        setLeaderDialog(null);
        return;
      }
      const record: VaultRecord = {
        id: shortened,
        tag,
        title: getDetailTitle(),
        address: shortened,
        apr: "",
        tvl: "",
        updatedAt: Date.now(),
      };
      await saveTag(record);
      if (target) {
        ensureDetailBadge(target, tag);
      }
      setLeaderDialog(null);
    },
    [saveTag],
  );

  useEffect(() => {
    const updateActive = () => setIsActive(isHyperliquidVaults());
    updateActive();
    const interval = window.setInterval(updateActive, 1000);
    window.addEventListener("popstate", updateActive);
    window.addEventListener("hashchange", updateActive);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("popstate", updateActive);
      window.removeEventListener("hashchange", updateActive);
    };
  }, []);

  useEffect(() => {
    loadSettings()
      .then((next) => {
        setSettings(next);
        setPanelPosition(next.panelPosition ?? defaultSettings.panelPosition!);
      })
      .catch((error) => console.error(error));
  }, []);

  useEffect(() => {
    if (!isActive) return;
    loadAllTags().catch((error) => console.error(error));
  }, [isActive, loadAllTags]);

  useEffect(() => {
    if (!isActive) return;
    scanRows();
  }, [isActive, scanRows, tagVersion]);

  useEffect(() => {
    if (!isActive) return;
    let scheduled = false;
    const observer = new MutationObserver(() => {
      if (scheduled) return;
      scheduled = true;
      window.requestAnimationFrame(() => {
        scheduled = false;
        scanRows();
        ensurePagination();
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });
    const interval = window.setInterval(() => {
      ensurePagination();
    }, 2500);
    return () => {
      observer.disconnect();
      window.clearInterval(interval);
    };
  }, [isActive, scanRows]);

  useEffect(() => {
    if (!isActive) return;
    const clickHandler = (event: MouseEvent) => {
      if (leaderDialog) return;
      if (!isVaultDetailPage()) return;
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (pickerRef.current && pickerRef.current.contains(target)) {
        return;
      }
      const address = extractAddressFromText(target.textContent);
      if (!address) return;
      const rect = target.getBoundingClientRect();
      const cached = tagCacheRef.current.get(address);
      ensureDetailBadge(target, cached?.tag ?? null);
      setDetailPicker({
        target,
        address,
        top: rect.bottom + window.scrollY + 6,
        left: rect.left + window.scrollX,
      });
    };
    document.addEventListener("click", clickHandler);
    return () => {
      document.removeEventListener("click", clickHandler);
    };
  }, [isActive, leaderDialog]);

  useEffect(() => {
    if (!detailPicker) return;
    const handleOutside = (event: MouseEvent) => {
      const node = event.target as Node | null;
      if (!node) return;
      if (
        pickerRef.current?.contains(node) ||
        detailPicker.target.contains(node)
      ) {
        return;
      }
      setDetailPicker(null);
    };
    document.addEventListener("mousedown", handleOutside);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
    };
  }, [detailPicker]);

  useEffect(() => {
    if (!isActive) return;
    const handleClick = (event: MouseEvent) => {
      if (!leaderDialog) return;
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (leaderDialogRef.current && leaderDialogRef.current.contains(target))
        return;
      const panel = document.getElementById(PANEL_ID);
      if (panel && panel.contains(target)) return;
      setLeaderDialog(null);
    };
    document.addEventListener("mousedown", handleClick);
    return () => {
      document.removeEventListener("mousedown", handleClick);
    };
  }, [isActive, leaderDialog]);

  useEffect(() => {
    if (!isActive) return;
    const onClick = (event: MouseEvent) => {
      if (!document.body.classList.contains(SETUP_CLASS)) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const row = target?.closest("tr") as HTMLTableRowElement | null;
      if (!row) return;
      const table = row.closest("table");
      if (!table) return;
      const tables = Array.from(document.querySelectorAll("table"));
      const tableIndex = tables.indexOf(table);
      updateSettings((prev) => ({ ...prev, tableIndex }));
      document.body.classList.remove(SETUP_CLASS);
      event.preventDefault();
    };
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("click", onClick);
    };
  }, [isActive, updateSettings]);

  const handleSetupToggle = useCallback(() => {
    document.body.classList.toggle(SETUP_CLASS);
  }, []);

  const handleFilterToggle = useCallback(
    (tag: VaultTag) => {
      updateSettings((prev) => ({
        ...prev,
        tagFilters: {
          ...prev.tagFilters,
          [tag]: !prev.tagFilters[tag],
        },
      }));
    },
    [updateSettings],
  );

  const handleMinTvlChange = useCallback(
    (value: string) => {
      const parsed = value.trim() === "" ? null : Number.parseFloat(value);
      updateSettings((prev) => ({
        ...prev,
        minTvl: Number.isFinite(parsed) ? parsed : null,
      }));
    },
    [updateSettings],
  );

  const handleMinAprChange = useCallback(
    (value: string) => {
      const parsed = value.trim() === "" ? null : Number.parseFloat(value);
      updateSettings((prev) => ({
        ...prev,
        minApr: Number.isFinite(parsed) ? parsed : null,
      }));
    },
    [updateSettings],
  );

  const handleMinAgeChange = useCallback(
    (value: string) => {
      const parsed = value.trim() === "" ? null : Number.parseFloat(value);
      updateSettings((prev) => ({
        ...prev,
        minAgeDays: Number.isFinite(parsed) ? parsed : null,
      }));
    },
    [updateSettings],
  );

  const handleCollapseToggle = useCallback(() => {
    updateSettings((prev) => ({
      ...prev,
      panelCollapsed: !prev.panelCollapsed,
    }));
  }, [updateSettings]);

  const openLeaderDialogFromText = useCallback((text: string) => {
    const address = extractFullAddressFromText(text);
    if (!address || !address.startsWith("0x")) {
      return null;
    }
    setLeaderDialog({ address });
    return address;
  }, []);

  const handleDragStart = useCallback(
    (event: ReactMouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest(".hl-panel-collapse")) {
        return;
      }
      event.preventDefault();
      const startX = event.clientX;
      const startY = event.clientY;
      const startTop = panelPositionRef.current.top;
      const startRight = panelPositionRef.current.right;

      const handleMove = (moveEvent: MouseEvent) => {
        const nextTop = Math.max(8, startTop + (moveEvent.clientY - startY));
        const nextRight = Math.max(
          8,
          startRight - (moveEvent.clientX - startX),
        );
        setPanelPosition({ top: nextTop, right: nextRight });
      };

      const handleUp = () => {
        const currentPosition = panelPositionRef.current;
        updateSettings((prev) => ({
          ...prev,
          panelPosition: {
            top: currentPosition.top,
            right: currentPosition.right,
          },
        }));
        window.removeEventListener("mousemove", handleMove);
        window.removeEventListener("mouseup", handleUp);
      };

      window.addEventListener("mousemove", handleMove);
      window.addEventListener("mouseup", handleUp);
    },
    [updateSettings],
  );

  const panel = useMemo(() => {
    if (!isActive) return null;
    const collapsed = Boolean(settings.panelCollapsed);
    return (
      <div
        id={PANEL_ID}
        data-collapsed={collapsed ? "true" : "false"}
        style={{ top: panelPosition.top, right: panelPosition.right }}
      >
        <div
          className="hl-panel-header"
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
          }}
          onMouseDown={handleDragStart}
        >
          <span className="hl-panel-title">Hyperliquid Vault Tags</span>
          <button
            className="hl-panel-collapse"
            style={{ height: "20px" }}
            data-action="collapse"
            type="button"
            aria-label={collapsed ? "Expand panel" : "Collapse panel"}
            title={collapsed ? "Expand panel" : "Collapse panel"}
            onClick={handleCollapseToggle}
          >
            {collapsed ? "🔳" : "_"}
          </button>
        </div>
        {!collapsed ? (
          <>
            <div className="hl-panel-actions">
              <button
                className="hl-panel-btn"
                data-action="setup"
                type="button"
                onClick={handleSetupToggle}
              >
                Setup mode
              </button>
              <label className="hl-panel-range">
                <span>Leader address</span>
                <input
                  className="hl-panel-input"
                  type="text"
                  placeholder="Paste 0x…"
                  value={leaderInput}
                  onChange={(event) => setLeaderInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter") return;
                    const address = openLeaderDialogFromText(leaderInput);
                    if (address) {
                      setLeaderInput(formatAddress(address));
                    }
                  }}
                  onPaste={(event) => {
                    event.preventDefault();
                    const text = event.clipboardData.getData("text");
                    const address = openLeaderDialogFromText(text);
                    if (!address) {
                      setLeaderInput(text);
                      return;
                    }
                    setLeaderInput(formatAddress(address));
                  }}
                />
              </label>
              <div className="hl-panel-filter">
                <label className="hl-panel-checkbox">
                  <input
                    type="checkbox"
                    checked={settings.tagFilters.good}
                    onChange={() => handleFilterToggle("good")}
                  />
                  <span>Good</span>
                </label>
                <label className="hl-panel-checkbox">
                  <input
                    type="checkbox"
                    checked={settings.tagFilters.bad}
                    onChange={() => handleFilterToggle("bad")}
                  />
                  <span>Bad</span>
                </label>
                <label className="hl-panel-checkbox">
                  <input
                    type="checkbox"
                    checked={settings.tagFilters.blocked}
                    onChange={() => handleFilterToggle("blocked")}
                  />
                  <span>No deposit</span>
                </label>
              </div>
              <div className="hl-panel-status">
                Hidden vaults: {hiddenCount}
              </div>
              <div className="hl-panel-range">
                <label>
                  <span>Min TVL</span>
                  <input
                    className="hl-panel-input"
                    type="number"
                    min={0}
                    step="0.01"
                    value={settings.minTvl ?? ""}
                    placeholder="e.g. 100000"
                    onChange={(event) => handleMinTvlChange(event.target.value)}
                  />
                </label>
                <label>
                  <span>Min APR %</span>
                  <input
                    className="hl-panel-input"
                    type="number"
                    min={0}
                    step="0.01"
                    value={settings.minApr ?? ""}
                    placeholder="e.g. 50"
                    onChange={(event) => handleMinAprChange(event.target.value)}
                  />
                </label>
                <label>
                  <span>Min Age (days)</span>
                  <input
                    className="hl-panel-input"
                    type="number"
                    min={0}
                    step="1"
                    value={settings.minAgeDays ?? ""}
                    placeholder="e.g. 7"
                    onChange={(event) => handleMinAgeChange(event.target.value)}
                  />
                </label>
              </div>
            </div>
            <div className="hl-panel-status">Ready</div>
          </>
        ) : null}
      </div>
    );
  }, [
    handleCollapseToggle,
    handleDragStart,
    handleFilterToggle,
    openLeaderDialogFromText,
    handleMinAgeChange,
    handleMinAprChange,
    handleMinTvlChange,
    handleSetupToggle,
    leaderInput,
    panelPosition,
    settings,
  ]);

  const rowPortals = rows.map((rowHandle) => {
    const cached = tagCacheRef.current.get(rowHandle.data.address);
    return (
      <RowTagSelect
        key={rowHandle.data.address}
        rowHandle={rowHandle}
        currentTag={cached?.tag ?? null}
        onChange={handleRowTagChange}
      />
    );
  });

  const detailPortal = detailPicker
    ? createPortal(
        <div
          className={DETAIL_PICKER_CLASS}
          ref={pickerRef}
          style={{ top: detailPicker.top, left: detailPicker.left }}
        >
          <select
            className={TAG_SELECT_CLASS}
            aria-label="Vault tag"
            value={tagCacheRef.current.get(detailPicker.address)?.tag ?? ""}
            onClick={(event) => event.stopPropagation()}
            onChange={(event) => {
              event.stopPropagation();
              handleDetailTagChange(
                detailPicker.address,
                detailPicker.target,
                event.target.value,
              );
            }}
          >
            <option value="">No tag</option>
            <option value="good">Good</option>
            <option value="bad">Bad</option>
            <option value="blocked">No deposit</option>
          </select>
        </div>,
        document.body,
      )
    : null;

  const leaderDialogPortal = leaderDialog
    ? createPortal(
        <div className={LEADER_DIALOG_CLASS}>
          <div className="hl-leader-dialog-backdrop" />
          <div className="hl-leader-dialog-content" ref={leaderDialogRef}>
            <div className="hl-leader-dialog-title">Tag leader</div>
            <div className="hl-leader-dialog-address">
              {leaderDialog.address}
            </div>
            <div className="hl-leader-dialog-actions">
              <button
                type="button"
                className="hl-panel-btn"
                onClick={() =>
                  handleLeaderTagChange(
                    leaderDialog.address,
                    leaderDialog.target,
                    "good",
                  )
                }
              >
                Good
              </button>
              <button
                type="button"
                className="hl-panel-btn"
                onClick={() =>
                  handleLeaderTagChange(
                    leaderDialog.address,
                    leaderDialog.target,
                    "bad",
                  )
                }
              >
                Bad
              </button>
              <button
                type="button"
                className="hl-panel-btn"
                onClick={() =>
                  handleLeaderTagChange(
                    leaderDialog.address,
                    leaderDialog.target,
                    "blocked",
                  )
                }
              >
                No deposit
              </button>
              <button
                type="button"
                className="hl-panel-btn"
                onClick={() => {
                  setLeaderDialog(null);
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )
    : null;

  if (!isActive) {
    return null;
  }

  return (
    <>
      {panel ? createPortal(panel, document.body) : null}
      {rowPortals}
      {detailPortal}
      {leaderDialogPortal}
    </>
  );
};

export default App;
