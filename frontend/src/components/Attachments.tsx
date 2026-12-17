import type { UploadedFile } from "../types";

export function AttachmentsBar({
  items,
  uploading,
  onOpen,
  onRemove,
}: {
  items: UploadedFile[];
  uploading: boolean;
  onOpen: (path: string) => void;
  onRemove: (path: string) => void;
}) {
  if (items.length === 0 && !uploading) return null;
  return (
    <div className="attachments-bar">
      {items.map((f) => (
        <span key={f.path} className="att-chip">
          <button type="button" className="att-open" onClick={() => onOpen(f.path)} title={f.path}>
            <span className={`badge ${f.kind}`}>{f.kind.toUpperCase()}</span>
            <span className="att-name">{f.path}</span>
          </button>
          <button
            type="button"
            className="att-del"
            onClick={() => onRemove(f.path)}
            aria-label={`${f.path} 제거`}
          >
            ✕
          </button>
        </span>
      ))}
      {uploading && <span className="muted">업로드 중…</span>}
    </div>
  );
}
