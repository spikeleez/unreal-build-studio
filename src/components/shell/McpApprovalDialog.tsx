import React, { useEffect, useState } from "react";
import type { Translate } from "../../app/types";
import { useI18n } from "../../i18n";
import type { McpApprovalGrant, McpApprovalRequest } from "../../types/mcp";
import { ForgeButton, ForgeCheckbox, ForgeModal } from "../ForgeUI";

function grantLabel(grant: McpApprovalGrant, t: Translate): string {
  switch (grant.kind) {
    case "local_runs":
      return t(
        `Sempre permitir builds locais de ${grant.profileName}`,
        `Always allow local builds of ${grant.profileName}`
      );
  }
}

/** An AI assistant asks to run something. Without an answer the action is cancelled. */
export const McpApprovalDialog: React.FC<{
  request: McpApprovalRequest | null;
  pendingCount: number;
  onRespond: (approved: boolean, remember: boolean) => void;
}> = ({ request, pendingCount, onRespond }) => {
  const { t } = useI18n();
  const [remember, setRemember] = useState(false);
  const requestId = request?.id;

  useEffect(() => {
    setRemember(false);
  }, [requestId]);

  return (
    <ForgeModal
      open={request !== null}
      onClose={() => onRespond(false, false)}
      label={request?.title}
      maxWidth="max-w-[520px]"
      footer={
        request && (
          <>
            {pendingCount > 1 && (
              <span className="mr-auto text-[12px] leading-[16px] text-[var(--label-secondary)]">
                {t(`Mais ${pendingCount - 1} esperando`, `${pendingCount - 1} more waiting`)}
              </span>
            )}
            <ForgeButton onClick={() => onRespond(false, false)}>{t("Negar", "Deny")}</ForgeButton>
            <ForgeButton
              variant={request.destructive ? "danger" : "primary"}
              onClick={() => onRespond(true, remember && request.offeredGrant !== null)}
            >
              {t("Permitir", "Allow")}
            </ForgeButton>
          </>
        )
      }
    >
      {request && (
        <>
          <div className="flex flex-col gap-[4px]">
            <h2 className="m-0 text-[16px] leading-[21px] font-bold text-[var(--label-primary)]">
              {request.title}
            </h2>
            <p className="m-0 text-[13px] leading-[19px] text-[var(--label-secondary)]">
              {t(`Pedido de ${request.client}.`, `Asked by ${request.client}.`)} {request.summary}
            </p>
          </div>

          {request.details.length > 0 && (
            <ul className="m-0 list-none flex flex-col gap-[4px] max-h-[240px] overflow-y-auto rounded-[10px] bg-[var(--surface-code)] border border-[var(--divider)] p-[12px]">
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

          {request.offeredGrant && (
            <ForgeCheckbox
              checked={remember}
              onChange={setRemember}
              label={grantLabel(request.offeredGrant, t)}
            />
          )}

          <p className="m-0 text-[12px] leading-[16px] text-[var(--label-secondary)]">
            {t(
              "Sem resposta em 5 minutos, nada é feito. As permissões ficam em Ajustes, Assistentes de IA.",
              "Without an answer in 5 minutes, nothing is done. Permissions are in Settings, AI assistants."
            )}
          </p>
        </>
      )}
    </ForgeModal>
  );
};
