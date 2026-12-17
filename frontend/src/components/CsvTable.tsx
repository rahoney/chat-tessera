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

  if (!rows.length) return <div className="empty">내용이 없습니다.</div>;

  return (
    <div className="csv">
      <div className="csv-bar">
        <input placeholder="검색…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <span className="muted">
          {body.length} / {rows.length - 1} 행
        </span>
      </div>
      <div className="csv-scroll">
        <table>
          <thead>
            <tr>
              {header.map((h, i) => (
                <th
                  key={i}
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
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {body.map((r, ri) => (
              <tr key={ri}>
                {header.map((_, ci) => (
                  <td key={ci}>{r[ci] ?? ""}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
