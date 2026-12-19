import { useMemo, useState } from "react";
import Papa from "papaparse";

export function CsvTable({ content }: { content: string }) {
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<{ col: number; dir: 1 | -1 } | null>(null);

  const parsed = useMemo(
    () => Papa.parse<string[]>(content.trim(), { skipEmptyLines: true }),
    [content],
  );
  const rows = parsed.data;
  const header = rows[0] ?? [];
  const body = useMemo(() => {
    let data = rows.slice(1);
    const q = filter.trim().toLowerCase();
    if (q) data = data.filter((r) => r.some((c) => c.toLowerCase().includes(q)));
    if (sort) {
      const { col, dir } = sort;
      data = [...data].sort((a, b) => {
        const x = a[col] ?? "";
        const y = b[col] ?? "";
        const nx = Number(x);
        const ny = Number(y);
        const numeric = x !== "" && y !== "" && !Number.isNaN(nx) && !Number.isNaN(ny);
        return (numeric ? nx - ny : x.localeCompare(y)) * dir;
      });
    }
    return data;
  }, [rows, filter, sort]);

  // Columns holding only numbers line up on the right.
  const numeric = useMemo(
    () =>
      (rows[0] ?? []).map((_, i) => {
        const cells = rows.slice(1).map((r) => (r[i] ?? "").trim());
        return cells.some(Boolean) && cells.every((c) => /^[-+]?[\d,.]*%?$/.test(c));
      }),
    [rows],
  );

  if (!rows.length) return <div className="muted">내용이 없습니다.</div>;

  return (
    <div className="csv">
      <div className="flex items-center gap-3 pt-0.5">
        <input
          className="field !h-9 max-w-56"
          placeholder="표에서 찾기"
          aria-label="표에서 찾기"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <span className="muted whitespace-nowrap tabular-nums">
          {filter.trim() ? `${body.length} / ${rows.length - 1}행` : `${rows.length - 1}행`}
        </span>
      </div>
      <div className="min-h-0 overflow-auto" tabIndex={0}>
        <table>
          <thead>
            <tr>
              {header.map((h, i) => (
                <th
                  key={i}
                  className={numeric[i] ? "r" : "text-left"}
                  aria-sort={
                    sort?.col === i ? (sort.dir === 1 ? "ascending" : "descending") : "none"
                  }
                >
                  <button
                    type="button"
                    title="눌러서 정렬"
                    onClick={() =>
                      setSort((s) =>
                        s?.col === i
                          ? s.dir === 1
                            ? { col: i, dir: -1 }
                            : null
                          : { col: i, dir: 1 },
                      )
                    }
                  >
                    {h}
                    {sort?.col === i ? (sort.dir === 1 ? " ▲" : " ▼") : ""}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {body.map((r, ri) => (
              <tr key={ri}>
                {header.map((_, ci) => (
                  <td key={ci} className={numeric[ci] ? "r" : ""}>
                    {r[ci] ?? ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
