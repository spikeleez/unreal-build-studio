import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../api/tauri";
import { useLatestRef } from "../../hooks/useLatestRef";
import type {
  CloudAccount,
  CloudDriveRoot,
  CloudFolderBreadcrumb,
  CloudRemoteFolder,
  CloudUploadTarget,
} from "../../types/models";
import { hasCompleteTrail, resolveTrail, withAccount, withDrive, withTrail } from "./cloudTarget";

export interface CloudFolderBrowser {
  drives: CloudDriveRoot[];
  loadingDrives: boolean;
  trail: CloudFolderBreadcrumb[];
  folders: CloudRemoteFolder[];
  loadingFolders: boolean;
  creatingFolder: boolean;
  error: string | null;
  selectAccount: (accountId: string) => void;
  selectDrive: (driveId: string) => void;
  openFolder: (folder: CloudRemoteFolder) => void;
  openCrumb: (index: number) => void;
  createFolder: (name: string) => Promise<boolean>;
  reload: () => void;
}

/** Browses the folders of a cloud account. The folder being shown is the chosen one. */
export function useCloudFolderBrowser(
  accounts: CloudAccount[],
  target: CloudUploadTarget,
  onChange: (next: CloudUploadTarget) => void
): CloudFolderBrowser {
  const [drives, setDrives] = useState<CloudDriveRoot[]>([]);
  const [loadingDrives, setLoadingDrives] = useState(false);
  const [folders, setFolders] = useState<CloudRemoteFolder[]>([]);
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const targetRef = useLatestRef(target);
  const onChangeRef = useLatestRef(onChange);
  const folderRequestRef = useRef(0);

  const { accountId, driveId } = target;
  const accountKnown = accounts.some((account) => account.id === accountId);
  const drive = drives.find((option) => option.id === driveId) ?? null;
  const sharedDriveId = drive?.isSharedDrive ? drive.id : null;
  const folderId = target.folderId || driveId;
  const trail = useMemo(() => resolveTrail(target), [target]);

  // A profile imported from another PC points to an account that does not exist here.
  useEffect(() => {
    if (accounts.length > 0 && !accountKnown) {
      onChangeRef.current({ ...targetRef.current, accountId: accounts[0].id });
    }
  }, [accounts, accountKnown, onChangeRef, targetRef]);

  const loadDrives = useCallback(async () => {
    if (!accountId || !accountKnown) return;
    setLoadingDrives(true);
    setError(null);
    try {
      const list = await api.listCloudDrives(accountId);
      if (targetRef.current.accountId !== accountId) return;
      setDrives(list);
      const current = targetRef.current;
      if (list.length > 0 && !list.some((option) => option.id === current.driveId)) {
        // Shared drives use the space of the company instead of the personal quota.
        const preferred = list.find((option) => option.isSharedDrive) ?? list[0];
        onChangeRef.current(withDrive(current, preferred));
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setLoadingDrives(false);
    }
  }, [accountId, accountKnown, onChangeRef, targetRef]);

  useEffect(() => {
    void loadDrives();
  }, [loadDrives]);

  const loadFolders = useCallback(async () => {
    if (!drive || !folderId) return;
    const request = ++folderRequestRef.current;
    setLoadingFolders(true);
    setError(null);
    try {
      const list = await api.listCloudFolders(accountId, sharedDriveId, folderId);
      if (folderRequestRef.current === request) setFolders(list);
    } catch (e) {
      if (folderRequestRef.current === request) setError(String(e));
    } finally {
      if (folderRequestRef.current === request) setLoadingFolders(false);
    }
  }, [accountId, drive, folderId, sharedDriveId]);

  useEffect(() => {
    void loadFolders();
  }, [loadFolders]);

  useEffect(() => {
    if (!drive || !folderId || folderId === drive.id || hasCompleteTrail(targetRef.current)) return;
    let cancelled = false;
    api
      .resolveCloudFolderTrail(accountId, sharedDriveId, drive.name, folderId)
      .then((resolved) => {
        const current = targetRef.current;
        if (cancelled || resolved.length === 0 || current.folderId !== folderId) return;
        onChangeRef.current(withTrail(current, resolved));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [accountId, drive, folderId, onChangeRef, sharedDriveId, targetRef]);

  const openFolder = (folder: CloudRemoteFolder) =>
    onChange(withTrail(target, [...trail, { id: folder.id, name: folder.name }]));

  return {
    drives,
    loadingDrives,
    trail,
    folders,
    loadingFolders,
    creatingFolder,
    error,
    selectAccount: (nextId) => {
      setDrives([]);
      setFolders([]);
      onChange(withAccount(target, nextId));
    },
    selectDrive: (nextId) => {
      const next = drives.find((option) => option.id === nextId);
      if (next) onChange(withDrive(target, next));
    },
    openFolder,
    openCrumb: (index) => {
      if (trail[index]?.id) onChange(withTrail(target, trail.slice(0, index + 1)));
    },
    createFolder: async (name) => {
      if (!drive || !name.trim()) return false;
      setCreatingFolder(true);
      setError(null);
      try {
        openFolder(await api.createCloudFolder(accountId, sharedDriveId, folderId, name.trim()));
        return true;
      } catch (e) {
        setError(String(e));
        return false;
      } finally {
        setCreatingFolder(false);
      }
    },
    reload: () => {
      void loadDrives();
      void loadFolders();
    },
  };
}
