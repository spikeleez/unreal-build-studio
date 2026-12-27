import React from "react";
import type { SurfaceProps } from "../../app/surfaces/surfaceTypes";
import { SurfaceBody } from "../surface/ForgeSurface";

export const ConsoleSurface: React.FC<SurfaceProps<"console">> = () => <SurfaceBody>{null}</SurfaceBody>;
