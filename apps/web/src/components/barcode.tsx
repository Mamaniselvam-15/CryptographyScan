"use client";
import { useEffect, useRef } from "react";
import JsBarcode from "jsbarcode";
import { Download } from "lucide-react";
import { Button } from "./ui";

const OPTIONS = { format: "CODE128", width: 2, height: 80, margin: 20, fontSize: 14, background: "#ffffff", lineColor: "#000000" } as const;

export function Barcode({ value, className }: { value: string; className?: string }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => { if (ref.current) JsBarcode(ref.current, value, OPTIONS); }, [value]);
  return <svg ref={ref} className={className} role="img" aria-label={`CODE128 barcode ${value}`} data-barcode={value} />;
}

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function BarcodeDownloads({ value }: { value: string }) {
  const svg = () => {
    const el = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    JsBarcode(el, value, { ...OPTIONS, xmlDocument: document });
    save(new Blob([new XMLSerializer().serializeToString(el)], { type: "image/svg+xml" }), `${value}.svg`);
  };
  const png = () => {
    const canvas = document.createElement("canvas");
    JsBarcode(canvas, value, { ...OPTIONS, width: 3, height: 120 });
    canvas.toBlob((b) => b && save(b, `${value}.png`), "image/png");
  };
  return <div className="flex gap-2"><Button variant="outline" size="sm" onClick={png}><Download className="size-3.5" />PNG</Button><Button variant="outline" size="sm" onClick={svg}><Download className="size-3.5" />SVG</Button></div>;
}
