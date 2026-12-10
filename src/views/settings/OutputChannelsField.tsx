import React, { useEffect, useState } from "react";
import { ForgeFieldLabel, ForgeTextField } from "../../components/ForgeUI";
import { useI18n } from "../../i18n";
import { DEFAULT_OUTPUT_CHANNELS } from "../../types/models";

const SEPARATOR = ", ";

function parseChannels(raw: string): string[] {
  const channels: string[] = [];
  for (const part of raw.split(",")) {
    const channel = part.trim().replace(/[\\/]/g, "-");
    if (channel.length > 0 && !channels.includes(channel)) channels.push(channel);
  }
  return channels;
}

export const OutputChannelsField: React.FC<{
  channels: string[] | undefined;
  onChange: (channels: string[]) => void;
}> = ({ channels, onChange }) => {
  const { t } = useI18n();
  const current = channels ?? DEFAULT_OUTPUT_CHANNELS;
  const [draft, setDraft] = useState(current.join(SEPARATOR));

  useEffect(() => {
    setDraft(current.join(SEPARATOR));
  }, [current]);

  const commit = () => {
    const parsed = parseChannels(draft);
    const next = parsed.length > 0 ? parsed : DEFAULT_OUTPUT_CHANNELS;
    setDraft(next.join(SEPARATOR));
    if (next.join() !== current.join()) onChange(next);
  };

  return (
    <ForgeFieldLabel
      label={t("Canais de saída (chave {Channel})", "Output channels ({Channel} key)")}
      hint={t(
        "Separados por vírgula. Cada perfil escolhe o seu canal na estrutura de saída.",
        "Comma separated. Each profile picks its channel in the output structure."
      )}
    >
      <ForgeTextField
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
        }}
        placeholder={DEFAULT_OUTPUT_CHANNELS.join(SEPARATOR)}
      />
    </ForgeFieldLabel>
  );
};
