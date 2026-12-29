import React from "react";
import type { SettingsSectionId, SurfaceProps } from "../../app/surfaces/surfaceTypes";
import { SurfaceBody } from "../surface/ForgeSurface";
import { AccountsSection } from "./AccountsSection";
import { AlertsSection } from "./AlertsSection";
import { AppearanceSection } from "./AppearanceSection";
import { DataSection } from "./DataSection";
import { EnvironmentSection } from "./EnvironmentSection";
import { GeneralSection } from "./GeneralSection";
import { McpSection } from "./McpSection";
import { ParticlesToggle } from "./ParticlesToggle";
import type { SettingsSectionProps } from "./settingsSection";
import { ThemePicker } from "./ThemePicker";
import { UpdatesSection } from "./UpdatesSection";

const SECTIONS: readonly { id: SettingsSectionId; component: React.FC<SettingsSectionProps> }[] = [
  { id: "appearance", component: AppearanceSection },
  { id: "general", component: GeneralSection },
  { id: "alerts", component: AlertsSection },
  { id: "accounts", component: AccountsSection },
  { id: "environment", component: EnvironmentSection },
  { id: "mcp", component: McpSection },
  { id: "updates", component: UpdatesSection },
  { id: "data", component: DataSection },
];

export const SettingsSurface: React.FC<SurfaceProps<"settings">> = ({ params }) => (
  <SurfaceBody>
    <div className="flex flex-col gap-[10px]">
      <ThemePicker />
      <ParticlesToggle />
    </div>
    <div className="flex flex-col gap-[8px]">
      {SECTIONS.map(({ id, component: Section }) => (
        <Section key={id} revealed={params.section === id} />
      ))}
    </div>
  </SurfaceBody>
);
