// Render a React element offscreen and save it as a letter-size PDF.
// The element marks page-safe pieces with data-pdf-block (never nested); a block
// with data-keep-next is kept on the same page as the block after it.
import { createRoot } from "react-dom/client";
import { jsPDF } from "jspdf";
import html2canvas from "html2canvas";

export async function elementToPdf(element, filename, { width = 780 } = {}) {
  const host = document.createElement("div");
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${width}px;background:#fff;padding:0;`;
  document.body.appendChild(host);
  const root = createRoot(host);
  root.render(element);
  await new Promise((r) => setTimeout(r, 250));
  try {
    const blocks = [...host.querySelectorAll("[data-pdf-block]")];
    const pdf = new jsPDF({ unit: "pt", format: "letter" });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const margin = 36;
    const usableW = pageW - margin * 2;
    const k = usableW / width;                       // px -> pt
    const shots = [];
    for (const el of blocks) {
      const canvas = await html2canvas(el, { scale: 2, backgroundColor: "#ffffff", logging: false });
      const top = el.getBoundingClientRect().top;
      shots.push({ canvas, h: canvas.height / 2, top, keep: el.hasAttribute("data-keep-next") });
    }
    let y = margin;
    let prevBottom = null;
    for (let i = 0; i < shots.length; i++) {
      const s = shots[i];
      const gap = prevBottom == null ? 0 : Math.max(0, (s.top - prevBottom)) * k;
      const h = s.h * k;
      const need = h + (s.keep && shots[i + 1] ? shots[i + 1].h * k : 0);
      if (y > margin && y + gap + need > pageH - margin) { pdf.addPage(); y = margin; }
      else y += gap;
      pdf.addImage(s.canvas.toDataURL("image/jpeg", 0.92), "JPEG", margin, y, usableW, h);
      y += h;
      prevBottom = s.top + s.h;
    }
    const n = pdf.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      pdf.setPage(i); pdf.setFontSize(8); pdf.setTextColor(140);
      pdf.text(`Page ${i} of ${n}`, pageW - margin, pageH - 16, { align: "right" });
    }
    pdf.save(filename);
  } finally {
    root.unmount();
    host.remove();
  }
}
