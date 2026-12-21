/**
 * Ready-made parts for infographics drawn as HTML in an answer. The model writes a few plain tags with
 * these class names instead of designing every page from nothing: pages stay alike, short and readable,
 * and follow light and dark through the app's colours. `c1` to `c8` on a part picks its colour.
 */
export const KIT_CSS = `
.ig{--tone:var(--c1);display:grid;gap:18px}
.ig h1,.ig h2,.ig h3{margin:0;line-height:1.3;font-weight:700;color:var(--ink)}
.ig h1{font-size:24px}.ig h2{font-size:19px}.ig h3{font-size:16px}
.ig p{margin:0}
.ig .ig-lead{font-size:15px;color:var(--soft)}
.ig .c1{--tone:var(--c1)}.ig .c2{--tone:var(--c2)}.ig .c3{--tone:var(--c3)}.ig .c4{--tone:var(--c4)}
.ig .c5{--tone:var(--c5)}.ig .c6{--tone:var(--c6)}.ig .c7{--tone:var(--c7)}.ig .c8{--tone:var(--c8)}
.ig-tint{background:color-mix(in srgb,var(--tone) 10%,var(--bg))}

.ig-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:12px}
.ig-card{display:grid;align-content:start;gap:6px;padding:16px;border-radius:12px;
  background:color-mix(in srgb,var(--tone) 9%,var(--bg));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--tone) 22%,var(--bg))}
.ig-card>b:first-child,.ig-card>h3:first-child{color:color-mix(in srgb,var(--tone) 70%,var(--ink))}
.ig-card p,.ig-card li{font-size:14px;color:var(--soft)}
.ig-card ul{margin:0;padding-left:18px}

.ig-icon{display:inline-grid;place-items:center;width:40px;height:40px;border-radius:50%;font-size:20px;line-height:1;
  background:color-mix(in srgb,var(--tone) 16%,var(--bg));color:var(--tone)}

.ig-num{display:grid;gap:2px}
.ig-num b{font-size:34px;font-weight:750;line-height:1.1;letter-spacing:-.02em;color:var(--tone);font-variant-numeric:tabular-nums}
.ig-num small{font-size:14px;color:var(--soft)}
.ig-num em{font-style:normal;font-size:13px;font-weight:600;color:var(--ink)}

.ig-tag{display:inline-block;padding:2px 9px;border-radius:99px;font-size:12px;font-weight:600;
  background:color-mix(in srgb,var(--tone) 15%,var(--bg));color:color-mix(in srgb,var(--tone) 75%,var(--ink))}

.ig-timeline{list-style:none;margin:0;padding:0 0 0 22px;position:relative;display:grid;gap:16px}
.ig-timeline::before{content:"";position:absolute;left:6px;top:6px;bottom:6px;width:2px;background:var(--line)}
.ig-timeline>li{position:relative;display:grid;gap:2px}
.ig-timeline>li::before{content:"";position:absolute;left:-22px;top:5px;width:14px;height:14px;border-radius:50%;
  background:var(--bg);box-shadow:inset 0 0 0 3px var(--tone)}
.ig-timeline>li>b:first-child{font-size:13px;font-weight:650;color:var(--tone)}
.ig-timeline>li p{font-size:14px;color:var(--soft)}
.ig-timeline.ig-across{grid-auto-flow:column;grid-auto-columns:minmax(120px,1fr);padding:22px 0 0}
.ig-timeline.ig-across::before{left:6px;right:6px;top:6px;bottom:auto;width:auto;height:2px}
.ig-timeline.ig-across>li::before{left:0;top:-22px}

.ig-flow{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:8px}
.ig-flow>li{flex:1 1 120px;position:relative;display:grid;align-content:start;gap:4px;padding:12px 14px 12px 22px;
  background:color-mix(in srgb,var(--tone) 11%,var(--bg));clip-path:polygon(0 0,calc(100% - 12px) 0,100% 50%,calc(100% - 12px) 100%,0 100%,10px 50%)}
.ig-flow>li:first-child{padding-left:14px;clip-path:polygon(0 0,calc(100% - 12px) 0,100% 50%,calc(100% - 12px) 100%,0 100%)}
.ig-flow>li>b:first-child{color:color-mix(in srgb,var(--tone) 75%,var(--ink))}
.ig-flow>li p{font-size:13px;color:var(--soft)}

.ig-pyramid{list-style:none;margin:0;padding:0;display:grid;gap:4px;justify-items:center}
.ig-pyramid>li{width:calc(34% + (var(--i,1) - 1) * 16%);max-width:100%;padding:10px 14px;text-align:center;border-radius:6px;
  background:color-mix(in srgb,var(--tone) calc(36% - (var(--i,1) - 1) * 6%),var(--bg))}
.ig-pyramid>li:nth-child(1){--i:1}.ig-pyramid>li:nth-child(2){--i:2}.ig-pyramid>li:nth-child(3){--i:3}
.ig-pyramid>li:nth-child(4){--i:4}.ig-pyramid>li:nth-child(5){--i:5}
.ig-pyramid>li p{font-size:13px;color:var(--soft)}

.ig-compare{display:grid;grid-template-columns:1fr 1fr;gap:12px;position:relative}
.ig-compare>*{display:grid;align-content:start;gap:8px;padding:16px;border-radius:12px;background:color-mix(in srgb,var(--tone) 9%,var(--bg))}
.ig-compare>:nth-child(2){--tone:var(--c2)}
.ig-compare>*>h3:first-child,.ig-compare>*>b:first-child{color:color-mix(in srgb,var(--tone) 75%,var(--ink))}
.ig-compare ul{margin:0;padding-left:18px;font-size:14px}
.ig-compare.ig-vs{column-gap:30px}
.ig-compare.ig-vs::after{content:"VS";position:absolute;left:50%;top:50%;translate:-50% -50%;display:grid;place-items:center;
  width:38px;height:38px;border-radius:50%;font-size:12px;font-weight:800;background:var(--bg);color:var(--ink);box-shadow:0 0 0 2px var(--line)}

.ig-bars{list-style:none;margin:0;padding:0;display:grid;gap:10px}
.ig-bars>li{display:grid;grid-template-columns:minmax(70px,auto) 1fr auto;align-items:center;gap:10px;font-size:14px}
.ig-bars>li::after{content:"";grid-column:2;grid-row:1;height:10px;border-radius:99px;
  background:linear-gradient(var(--tone),var(--tone)) 0/calc(var(--v,0) * 1%) 100% no-repeat,var(--fill)}
.ig-bars>li>:last-child{grid-column:3;font-weight:650;font-variant-numeric:tabular-nums}

.ig-checks{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.ig-checks>li{position:relative;padding-left:26px}
.ig-checks>li::before{content:"✓";position:absolute;left:0;top:1px;display:grid;place-items:center;width:18px;height:18px;border-radius:50%;
  font-size:11px;font-weight:800;background:color-mix(in srgb,var(--c5) 20%,var(--bg));color:var(--c5)}
.ig-checks>li.ig-no::before{content:"✕";background:color-mix(in srgb,var(--c4) 18%,var(--bg));color:var(--c4)}

.ig-quote{margin:0;padding:14px 18px;border-left:4px solid var(--tone);border-radius:0 10px 10px 0;
  background:color-mix(in srgb,var(--tone) 8%,var(--bg));font-size:16px}

@media (max-width:520px){.ig-compare{grid-template-columns:1fr}.ig-compare.ig-vs::after{display:none}
  .ig-timeline.ig-across{grid-auto-flow:row;padding:0 0 0 22px}}
`;

/** Pages that use the kit or the app's colours get the app's colours; others stand on white paper. */
export const usesAppLook = (html: string) =>
  /var\(--(?:bg|side|fill|line|edge|ink|soft|jjok|c[1-8])\b|class\s*=\s*["'][^"']*\big\b/.test(
    html,
  );
