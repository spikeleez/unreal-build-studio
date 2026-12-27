import { useState } from "react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { CloudAccount } from "../../types/models";

export interface CloudAccountsController {
  accounts: CloudAccount[];
  busyId: string | null;
  verify: (account: CloudAccount) => Promise<void>;
  remove: (account: CloudAccount) => Promise<void>;
  /** Runs a connection and shows the new account. Rejects with the reason when it fails. */
  connect: (request: () => Promise<CloudAccount>) => Promise<void>;
}

export function useCloudAccounts(): CloudAccountsController {
  const { t } = useI18n();
  const { setSettings, settings, showToast } = useWorkspace();
  const [busyId, setBusyId] = useState<string | null>(null);

  const reload = async () => setSettings(await api.getGlobalSettings());

  const runFor = async (account: CloudAccount, action: () => Promise<string>) => {
    setBusyId(account.id);
    try {
      showToast(await action());
    } catch (e) {
      showToast(String(e));
    } finally {
      setBusyId(null);
    }
  };

  return {
    accounts: settings.cloudAccounts ?? [],
    busyId,
    verify: (account) =>
      runFor(account, async () => {
        const verified = await api.testCloudAccount(account.id);
        await reload();
        return t(`${verified.label} está conectada.`, `${verified.label} is connected.`);
      }),
    remove: (account) =>
      runFor(account, async () => {
        setSettings(await api.removeCloudAccount(account.id));
        return t(`${account.label} removida.`, `${account.label} removed.`);
      }),
    connect: async (request) => {
      const account = await request();
      await reload();
      showToast(t(`${account.label} conectada.`, `${account.label} connected.`));
    },
  };
}
