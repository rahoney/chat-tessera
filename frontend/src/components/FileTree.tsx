import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import type { FileEntry } from "../types";

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

export function FileTree({
  activePath,
  refreshKey,
  onOpenFile,
}: {
  activePath: string | null;
  refreshKey: number;
  onOpenFile: (path: string) => void;
}) {
  const [cwd, setCwd] = useState(".");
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

  return (
    <div className="file-tree">
      <div className="file-tree-bar">
        <button type="button" onClick={up} disabled={cwd === "."} title="상위 폴더">
          ↑
        </button>
        <span className="cwd" title={`workspace/${cwd === "." ? "" : cwd}`}>
          /{cwd === "." ? "" : cwd}
        </span>
        <button type="button" onClick={reload} title="새로고침">
          ↻
        </button>
      </div>
      {error && <div className="error">{error}</div>}
      <div className="conv-list">
        {entries.map((e) => (
          <button
            key={e.path}
            type="button"
            className={`file-entry${!e.is_dir && e.path === activePath ? " active" : ""}`}
            onClick={() => (e.is_dir ? setCwd(e.path) : onOpenFile(e.path))}
          >
            <span className="entry-icon">{e.is_dir ? "📁" : "📄"}</span>
            <span className="title" title={e.path}>
              {e.name}
            </span>
            {!e.is_dir && <span className="muted">{formatSize(e.size)}</span>}
          </button>
        ))}
        {loaded && entries.length === 0 && (
          <div className="muted empty-list">workspace/ 폴더가 비어 있습니다.</div>
        )}
      </div>
    </div>
  );
}
