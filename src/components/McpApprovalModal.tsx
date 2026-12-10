import React, { useEffect, useState } from "react";
import { ShieldAlert, ShieldQuestion } from "lucide-react";
import { ForgeButton, ForgeCheckbox, ForgeModal, ForgeStatusBadge } from "./ForgeUI";
import { useI18n } from "../i18n";
import type { McpApprovalGrant, McpApprovalRequest } from "../types/mcp";

type Translate = (pt: string, en: string) => string;

function grantLabel(grant: McpApprovalGrant, t: Translate): string {
  switch (grant.kind) {
    case "local_runs":
      return t(
        `Sempre permitir builds locais do perfil "${grant.profileName}"`,
        `Always allow local builds of "${grant.profileName}"`
      );
  }
}

export const McpApprovalModal: React.FC<{
  request: McpApprovalRequest | null;
  pendingCount: number;
  onRespond: (approved: boolean, remember: boolean) => void;
}> = ({ request, pendingCount, onRespond }) => {
  const { t } = useI18n();
  const [remember, setRemember] = useState(false);
  const Icon = request?.destructive ? ShieldAlert : ShieldQuestion;
  const requestId = request?.id;

  useEffect(() => {
    setRemember(false);
  }, [requestId]);

  return (
    <ForgeModal open={request !== null} onClose={() => onRespond(false, false)} maxWidth="max-w-[600px]">
      {request && (
        <>
          <div className="flex items-start gap-[14px]">
            <div
              className={`h-[42px] w-[42px] shrink-0 rounded-[12px] flex items-center justify-center border ${
                request.destructive
                  ? "bg-[var(--tint-red)] border-[var(--red)]/25 text-[var(--red)]"
                  : "bg-[var(--tint-yellow)] border-[var(--yellow)]/25 text-[var(--yellow)]"
              }`}
            >
              <Icon className="w-[20px] h-[20px]" />
            </div>
            <div className="flex flex-col gap-[4px] min-w-0">
              <div className="flex flex-wrap items-center gap-[8px]">
                <ForgeStatusBadge tone="neutral">MCP · {request.client}</ForgeStatusBadge>
                {pendingCount > 1 && (
                  <ForgeStatusBadge tone="yellow">
                    {t(`+${pendingCount - 1} na fila`, `+${pendingCount - 1} queued`)}
                  </ForgeStatusBadge>
                )}
              </div>
              <h2 className="text-[17px] leading-[22px] font-bold text-[var(--label-primary)] m-0">
                {request.title}
              </h2>
              <p className="text-[13px] leading-[18px] text-[var(--label-secondary)] m-0">{request.summary}</p>
            </div>
          </div>

          {request.details.length > 0 && (
            <ul className="m-0 pl-0 list-none flex flex-col gap-[4px] max-h-[260px] overflow-y-auto rounded-[8px] bg-[var(--surface-code)] border border-[var(--divider)] p-[12px]">
              {request.details.map((line) => (
                <li
                  key={line}
                  className="font-mono-code text-[11px] leading-[15px] text-[var(--label-primary)] break-all"
                >
                  {line}
                </li>
              ))}
            </ul>
          )}

          <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0">
            {t(
              `Pedido pela ferramenta ${request.tool}. Se ninguém responder em 5 minutos, a ação é cancelada.`,
              `Requested by the ${request.tool} tool. If nobody answers within 5 minutes, the action is cancelled.`
            )}
          </p>

          {request.offeredGrant && (
            <div className="flex flex-col gap-[2px]">
              <ForgeCheckbox
                checked={remember}
                onChange={setRemember}
                label={grantLabel(request.offeredGrant, t)}
              />
              <span className="text-[11px] leading-[14px] text-[var(--label-secondary)] pl-[28px]">
                {t(
                  "Vale só para builds locais. Uploads para a Steam continuam pedindo aprovação. Revogue em Configurações > MCP.",
                  "Local builds only. Steam uploads still ask. Revoke it in Settings > MCP."
                )}
              </span>
            </div>
          )}

          <div className="flex justify-end gap-[10px]">
            <ForgeButton variant="secondary" onClick={() => onRespond(false, false)}>
              {t("Negar", "Deny")}
            </ForgeButton>
            <ForgeButton
              variant={request.destructive ? "danger" : "primary"}
              onClick={() => onRespond(true, remember && request.offeredGrant !== null)}
            >
              {t("Aprovar", "Approve")}
            </ForgeButton>
          </div>
        </>
      )}
    </ForgeModal>
  );
};
