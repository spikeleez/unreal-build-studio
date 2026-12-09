import React, { useState } from "react";
import { ForgeButton, ForgeFieldLabel, ForgeModal, ForgeTextField } from "../../components/ForgeUI";
import { useRetainedValue } from "../../hooks/useRetainedValue";
import { useI18n } from "../../i18n";
import type { ProfileNameRequest } from "../useAppController";

interface ProfileNameModalProps {
  request: ProfileNameRequest | null;
  onClose: () => void;
  onSubmit: (name: string) => Promise<void>;
}

const ProfileNameForm: React.FC<{
  request: ProfileNameRequest;
  onClose: () => void;
  onSubmit: (name: string) => Promise<void>;
}> = ({ request, onClose, onSubmit }) => {
  const { t } = useI18n();
  const [name, setName] = useState(request.initialName);
  const isDuplicate = request.kind === "duplicate";

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void onSubmit(name);
      }}
      className="flex flex-col gap-[14px]"
    >
      <ForgeFieldLabel label={t("Nome do perfil", "Profile name")}>
        <ForgeTextField
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("Ex: MeuJogo / Steam Playtest", "e.g. MyGame / Steam Playtest")}
          autoFocus
        />
      </ForgeFieldLabel>
      <div className="flex justify-end gap-[10px]">
        <ForgeButton onClick={onClose}>{t("Cancelar", "Cancel")}</ForgeButton>
        <ForgeButton type="submit" variant="primary" disabled={!name.trim()}>
          {isDuplicate ? t("Duplicar perfil", "Duplicate profile") : t("Criar perfil", "Create profile")}
        </ForgeButton>
      </div>
    </form>
  );
};

export const ProfileNameModal: React.FC<ProfileNameModalProps> = ({ request, onClose, onSubmit }) => {
  const { t } = useI18n();
  const displayedRequest = useRetainedValue(request);

  return (
    <ForgeModal open={Boolean(request)} onClose={onClose} maxWidth="max-w-[440px]">
      <span className="text-[10px] text-[var(--profile-ink)] uppercase">
        {t("PERFIS DE PROJETO", "PROJECT PROFILES")}
      </span>
      <h2 className="text-[20px] leading-[24px] font-bold text-[var(--label-primary)]">
        {displayedRequest?.kind === "duplicate"
          ? t("Duplicar configuração do perfil", "Duplicate profile settings")
          : t("Criar novo perfil", "Create new profile")}
      </h2>
      {displayedRequest && (
        <ProfileNameForm
          key={`${displayedRequest.kind}:${displayedRequest.initialName}`}
          request={displayedRequest}
          onClose={onClose}
          onSubmit={onSubmit}
        />
      )}
    </ForgeModal>
  );
};
