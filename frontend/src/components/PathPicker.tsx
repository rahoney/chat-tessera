export function PathPicker({
  items,
  selectedIndex,
  onPick,
}: {
  items: string[];
  selectedIndex: number;
  onPick: (path: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="path-picker" role="listbox">
      <div className="path-picker-head muted">workspace 파일 선택 (↑↓ 이동, Enter/Tab 삽입)</div>
      {items.map((p, idx) => (
        <button
          key={p}
          type="button"
          className={`path-item${idx === selectedIndex ? " on" : ""}`}
          onMouseDown={(e) => {
            e.preventDefault(); // keep textarea focus
            onPick(p);
          }}
        >
          📄 {p}
        </button>
      ))}
    </div>
  );
}
