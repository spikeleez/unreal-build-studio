import React, { useMemo, useRef, useState } from "react";
import { Download, MoreHorizontal, Trash2 } from "lucide-react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { formatHistoryAsCsv } from "../../app/services/exporters";
import { useI18n } from "../../i18n";
import type { BuildHistoryEntry } from "../../types/models";
import { ForgeIconButton } from "../ForgeIconButton";
import { ForgeMenu } from "../ForgeMenu";
import { ForgeButton, ForgeConfirmDialog, ForgeSearchField, ForgeSelect } from "../ForgeUI";
import { SurfaceSection } from "../surface/ForgeSurface";
import { groupByDay } from "./historyDays";
import { HistoryEntryRow } from "./HistoryEntryRow";
import { useHistoryFilter, type HistoryResultFilter } from "./useHistoryFilter";

const PAGE_SIZE = 30;

const HistoryMenu: React.FC<{ entries: BuildHistoryEntry[] }> = ({ entries }) => {
  const { t, lang } = useI18n();
  const { history, profile, refreshDiskAndSdk, setHistory, settings, showToast } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const attempt = async (action: () => Promise<void>) => {
    try {
      await action();
    } catch (e) {
      showToast(String(e));
    }
  };

  const exportCsv = () =>
    attempt(async () => {
      const path = await api.pickSavePath(
        t("Exportar histórico", "Export history"),
        t("historico-builds.csv", "build-history.csv"),
        { name: "CSV", extensions: ["csv"] }
      );
      if (!path) return;
      await api.writeTextFile(path, formatHistoryAsCsv(entries, lang));
      showToast(t(`Histórico exportado para ${path}`, `History exported to ${path}`));
    });

  const clearAll = () =>
    attempt(async () => {
      setConfirmingClear(false);
      await api.clearBuildHistory();
      setHistory([]);
      void refreshDiskAndSdk(profile, settings);
    });

  return (
    <>
      <ForgeIconButton
        ref={buttonRef}
        size="sm"
        label={t("Opções do histórico", "History options")}
        ariaHasPopup="menu"
        active={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <MoreHorizontal className="w-[16px] h-[16px]" />
      </ForgeIconButton>
      <ForgeMenu
        open={open}
        anchorRef={buttonRef}
        onClose={() => setOpen(false)}
        label={t("Opções do histórico", "History options")}
        groups={[
          [
            {
              id: "export",
              label: t("Exportar CSV", "Export CSV"),
              icon: <Download className="w-[15px] h-[15px]" />,
              disabled: entries.length === 0,
              onSelect: () => void exportCsv(),
            },
          ],
          [
            {
              id: "clear",
              label: t("Limpar histórico", "Clear history"),
              icon: <Trash2 className="w-[15px] h-[15px]" />,
              tone: "danger",
              disabled: history.length === 0,
              onSelect: () => setConfirmingClear(true),
            },
          ],
        ]}
      />
      <ForgeConfirmDialog
        open={confirmingClear}
        title={t("Limpar todo o histórico?", "Clear the whole history?")}
        message={t(
          "Os registros e logs de todos os projetos são apagados. Os arquivos das builds continuam no disco.",
          "The records and logs of every project are deleted. The build files stay on disk."
        )}
        confirmLabel={t("Limpar", "Clear")}
        cancelLabel={t("Cancelar", "Cancel")}
        onCancel={() => setConfirmingClear(false)}
        onConfirm={() => void clearAll()}
      />
    </>
  );
};

export interface HistorySectionProps {
  /** Null lists the builds of every project. */
  profileId: string | null;
  openEntryId: string | null;
  focusedEntryId: string | null;
  onOpenEntryChange: (entryId: string | null) => void;
}

export const HistorySection: React.FC<HistorySectionProps> = ({
  profileId,
  openEntryId,
  focusedEntryId,
  onOpenEntryChange,
}) => {
  const { t, lang } = useI18n();
  const { history } = useWorkspace();
  const filter = useHistoryFilter(history, profileId);
  const [limit, setLimit] = useState(PAGE_SIZE);

  const focusedIndex = filter.entries.findIndex((entry) => entry.id === focusedEntryId);
  const visibleCount = Math.max(limit, focusedIndex + 1);
  const days = useMemo(
    () => groupByDay(filter.entries.slice(0, visibleCount), lang),
    [filter.entries, visibleCount, lang]
  );

  return (
    <SurfaceSection
      title={t("Histórico", "History")}
      action={<HistoryMenu entries={filter.entries} />}
    >
      {history.length > 0 && (
        <div className="grid grid-cols-[minmax(0,1fr)_130px] gap-[8px]">
          <ForgeSearchField
            value={filter.search}
            onChange={filter.setSearch}
            placeholder={t("Versão, branch, commit…", "Version, branch, commit…")}
          />
          <ForgeSelect
            aria-label={t("Resultado", "Result")}
            value={filter.result}
            onChange={(e) => filter.setResult(e.target.value as HistoryResultFilter)}
          >
            <option value="all">{t("Todas", "All")}</option>
            <option value="success">{t("Concluídas", "Succeeded")}</option>
            <option value="failed">{t("Com falha", "Failed")}</option>
            <option value="cancelled">{t("Canceladas", "Cancelled")}</option>
          </ForgeSelect>
        </div>
      )}
      {days.length === 0 && (
        <p className="m-0 py-[10px] text-[12px] leading-[16px] text-[var(--label-secondary)]">
          {history.length === 0
            ? t("Nenhuma build ainda.", "No builds yet.")
            : t("Nada encontrado com esse filtro.", "Nothing matches this filter.")}
        </p>
      )}
      {days.map((day) => (
        <div key={day.key} className="flex flex-col gap-[6px]">
          <h4 className="m-0 px-[2px] text-[11.5px] leading-[15px] font-medium text-[var(--label-secondary)]">
            {day.label}
          </h4>
          <ul className="m-0 p-0 list-none rounded-[13px] border border-[var(--divider)] bg-[var(--fill-tertiary)] divide-y divide-[var(--divider)] overflow-hidden">
            {day.entries.map((entry) => (
              <HistoryEntryRow
                key={entry.id}
                entry={entry}
                open={entry.id === openEntryId}
                focused={entry.id === focusedEntryId}
                onToggle={() => onOpenEntryChange(entry.id === openEntryId ? null : entry.id)}
              />
            ))}
          </ul>
        </div>
      ))}
      {filter.entries.length > visibleCount && (
        <ForgeButton variant="ghost" onClick={() => setLimit(visibleCount + PAGE_SIZE)}>
          {t("Mostrar mais", "Show more")}
        </ForgeButton>
      )}
    </SurfaceSection>
  );
};
