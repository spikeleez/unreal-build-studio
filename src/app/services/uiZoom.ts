import { getCurrentWebview } from "@tauri-apps/api/webview";

export async function applyWebviewZoom(percent: number): Promise<void> {
  try {
    await getCurrentWebview().setZoom(percent / 100);
  } catch {
    // Not running inside Tauri (plain browser preview).
  }
}
