"use client";

// Client-side "export to PDF" for the same header/rows every Excel export
// already builds. Deliberately uses the browser's own print engine (a hidden
// iframe holding a plain table, then print()) instead of a PDF library: the
// browser already renders Hebrew/Greek text, RTL order and the app's font
// correctly, whereas a canvas/PDF-library approach needs a bundled Hebrew
// font and manual bidi handling. In the print dialog she picks "Save as PDF".
const escapeHtml = (v: string | number) =>
  String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function downloadPdf(title: string, header: string[], rows: (string | number)[][], dir: "rtl" | "ltr") {
  const iframe = document.createElement("iframe");
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument;
  const win = iframe.contentWindow;
  if (!doc || !win) {
    console.error("downloadPdf: could not create the print frame");
    iframe.remove();
    return;
  }
  const head = header.map((h) => `<th>${escapeHtml(h)}</th>`).join("");
  const body = rows.map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`).join("");
  doc.open();
  doc.write(`<!DOCTYPE html><html dir="${dir}"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
    @page { size: A4 landscape; margin: 12mm; }
    body { font-family: "Noto Sans Hebrew", "Noto Sans", Arial, sans-serif; color: #0b1f38; font-size: 11px; }
    h1 { font-size: 16px; font-weight: 300; margin: 0 0 10px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { text-align: start; padding: 5px 6px; border-bottom: 1px solid #e3e6ec; vertical-align: top; }
    th { border-bottom: 1.5px solid #0b1f38; font-size: 9px; text-transform: uppercase; letter-spacing: .06em; }
    thead { display: table-header-group; } tr { break-inside: avoid; }
  </style></head><body><h1>${escapeHtml(title)}</h1><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></body></html>`);
  doc.close();
  const cleanup = () => iframe.remove();
  win.addEventListener("afterprint", cleanup);
  // Give the frame a tick to lay out before the print dialog opens.
  setTimeout(() => {
    win.focus();
    win.print();
  }, 150);
}
