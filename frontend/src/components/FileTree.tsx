import { CornerLeftUp, Folder, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { chatFolder, kindFromPath, splitPath } from "../lib/files";
import type { FileEntry } from "../types";
import { FileIcon } from "./icons";
import { IconButton } from "./ui/button";

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

/** Opens on the files of the conversation; one level up are the shared ones. */
export function FileTree({
  chatId,
  titles,
  activePath,
  refreshKey,
  onOpenFile,
}: {
  chatId: string;
  titles: ReadonlyMap<string, string>;
  activePath: string | null;
  refreshKey: number;
  onOpenFile: (path: string) => void;
}) {
  const [cwd, setCwd] = useState(chatFolder(chatId));
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchDir = useCallback(async (dir: string) => {
    const res = await api.files(dir);
    return res;
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchDir(cwd)
      .then((res) => {
        if (cancelled) return;
        setCwd(res.path || ".");
        setEntries(res.entries);
        setError(null);
        setLoaded(true);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError((e as Error).message);
        setLoaded(true);
        if (cwd !== ".") setCwd(".");
      });
    return () => {
      cancelled = true;
    };
  }, [cwd, refreshKey, fetchDir]);

  const reload = () => {
    void fetchDir(cwd)
      .then((res) => {
        setCwd(res.path || ".");
        setEntries(res.entries);
        setError(null);
        setLoaded(true);
      })
      .catch((e: unknown) => setError((e as Error).message));
  };

  const up = () => {
    if (cwd === ".") return;
    const parts = cwd.split("/");
    parts.pop();
    setCwd(parts.join("/") || ".");
  };

  const titleOf = (id: string) =>
    id === chatId ? "이 대화의 파일" : (titles.get(id) ?? "저장하지 않은 대화");
  const place = splitPath(cwd);
  let heading = cwd;
  if (cwd === ".") heading = "공용 파일";
  else if (cwd === "chats") heading = "대화별 파일";
  else if (place.chat) heading = [titleOf(place.chat), place.path].filter(Boolean).join(" / ");
  const nameOf = (e: FileEntry) => {
    if (e.path === "chats") return "대화별 파일";
    const { chat, path } = splitPath(e.path);
    return chat && !path ? titleOf(chat) : e.name;
  };

  return (
    <>
      <div className="flex items-center gap-1">
        <IconButton label="상위 폴더" onClick={up} disabled={cwd === "."}>
          <CornerLeftUp />
        </IconButton>
        <span className="clipped text-sm text-soft" title={heading}>
          {heading}
        </span>
        <IconButton label="새로고침" onClick={reload}>
          <RefreshCw />
        </IconButton>
      </div>
      <div className="side-list">
        {error && <div className="tip error">{error}</div>}
        {entries.map((e) => (
          <button
            key={e.path}
            type="button"
            className={`side-row${!e.is_dir && e.path === activePath ? " bg-fill font-semibold" : ""}`}
            title={nameOf(e)}
            onClick={() => (e.is_dir ? setCwd(e.path) : onOpenFile(e.path))}
          >
            {e.is_dir ? (
              <Folder aria-hidden className="text-soft" />
            ) : (
              <FileIcon kind={kindFromPath(e.path)} className="text-soft" />
            )}
            <span className="clipped">{nameOf(e)}</span>
            {!e.is_dir && (
              <span className="shrink-0 text-[13px] text-soft tabular-nums">
                {formatSize(e.size)}
              </span>
            )}
          </button>
        ))}
        {loaded && !error && entries.length === 0 && (
          <div className="tip">아직 파일이 없습니다. 첨부하거나 만들어 달라고 해 보세요.</div>
        )}
      </div>
    </>
  );
}
