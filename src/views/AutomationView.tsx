import React from "react";
import { useI18n } from "../i18n";
import { ElasticScrollArea } from "../components/MotionPrimitives";
import { ForgePageHeader } from "../components/ForgeUI";
import { BuildQueuePanel } from "../components/automation/BuildQueuePanel";
import { BuildSchedulesPanel } from "../components/automation/BuildSchedulesPanel";
import { useBuildQueue } from "../hooks/useBuildQueue";
import { useBuildSchedules } from "../hooks/useBuildSchedules";
import type { BuildProfile } from "../types/models";

export const AutomationView: React.FC<{
  profiles: BuildProfile[];
  activeProfile: BuildProfile | null;
  onNotify: (message: string) => void;
}> = ({ profiles, activeProfile, onNotify }) => {
  const { t } = useI18n();
  const queue = useBuildQueue();
  const schedules = useBuildSchedules();
  const pending = queue.queue.items.filter((i) => i.status === "pending").length;
  const activeSchedules = schedules.schedules.filter((s) => s.enabled).length;

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={t("WORKSPACE   /   AUTOMAÇÃO", "WORKSPACE   /   AUTOMATION")}
        rightMeta={t(
          `${pending} na fila     ·     ${activeSchedules} agendamento(s) ativo(s)`,
          `${pending} queued     ·     ${activeSchedules} active schedule(s)`
        )}
        title={t("Deixe as builds trabalharem por você.", "Let builds work for you.")}
        subtitle={t(
          "Enfileire vários projetos, agende builds noturnas e dispare builds a cada novo commit.",
          "Queue several projects, schedule nightly builds, and trigger builds on every new commit."
        )}
      />
      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[20px]"
      >
        <BuildQueuePanel
          controller={queue}
          profiles={profiles}
          activeProfileId={activeProfile?.id ?? null}
          onError={onNotify}
        />
        <BuildSchedulesPanel
          controller={schedules}
          profiles={profiles}
          activeProfileId={activeProfile?.id ?? null}
          onNotify={onNotify}
        />
      </ElasticScrollArea>
    </div>
  );
};
