const FONT = '"Segoe UI", "Microsoft YaHei", "Noto Sans CJK SC", "PingFang SC", Arial, sans-serif'

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

/**
 * Build a self-contained, offline HTML proof for the rendered vector figures.
 * The SVG is inlined (no CDN), and the editable Mermaid source stays attached.
 */
export function buildDiagramHtml({ diagrams, theme, title = '', includeSource = true }) {
  const isDark = Boolean(theme.variables?.darkMode)
  const multi = diagrams.length > 1
  const figures = diagrams.map((diagram, index) => {
    const caption = multi ? `图 ${String(index + 1)}${title ? ` · ${escapeHtml(title)}` : ''}` : (title ? escapeHtml(title) : '')
    return [
      '<figure class="diagram">',
      caption ? `<figcaption>${caption}</figcaption>` : '',
      `<div class="vector">${diagram.svg}</div>`,
      includeSource ? '<details class="source"><summary>查看 Mermaid 源码（可编辑）</summary>' : '',
      includeSource ? `<pre><code>${escapeHtml(diagram.source)}</code></pre>` : '',
      includeSource ? '</details>' : '',
      '</figure>',
    ].join('\n')
  }).join('\n')

  return `<!doctype html>
<html lang="zh-CN" data-theme="${escapeHtml(theme.id)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="drawing-compat / Mermaid">
<title>${escapeHtml(title || 'Mermaid diagram')}</title>
<style>
  :root { color-scheme: ${isDark ? 'dark' : 'light'}; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: ${theme.pageBg}; color: ${theme.pageFg}; font-family: ${FONT}; }
  body { -webkit-font-smoothing: antialiased; }
  #sheet { width: max-content; max-width: none; padding: 32px 36px; background: ${theme.pageBg}; }
  figure.diagram { margin: 0; break-inside: avoid; page-break-inside: avoid; }
  figure.diagram + figure.diagram { margin-top: 34px; padding-top: 34px; border-top: 1px solid ${theme.border}; }
  figcaption { margin: 0 0 16px; color: ${theme.accent}; font-size: 15px; font-weight: 650; letter-spacing: .03em; }
  .vector { line-height: 0; }
  .vector > svg { display: block; max-width: none; }
  details.source { margin-top: 20px; max-width: 960px; border: 1px solid ${theme.border}; border-radius: 10px; background: ${theme.codeBg}; overflow: hidden; }
  details.source summary { cursor: pointer; padding: 10px 14px; color: ${theme.muted}; font-size: 13px; user-select: none; }
  details.source pre { margin: 0; padding: 14px 16px; border-top: 1px solid ${theme.border}; overflow: auto; color: ${theme.pageFg}; font: 13px/1.55 Consolas, "Cascadia Mono", "SFMono-Regular", Menlo, monospace; tab-size: 2; white-space: pre; }
  @media print {
    html, body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    #sheet { padding: 24px; }
    details.source { display: none; }
  }
</style>
</head>
<body>
<main id="sheet">
${figures}
</main>
</body>
</html>
`
}

export function serializeSvgDocument(svgMarkup) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n${svgMarkup}\n`
}
