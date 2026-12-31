import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { Html5Qrcode } from "html5-qrcode";
import { Camera, ImageUp, SwitchCamera } from "lucide-react";
import { Button, Select } from "@/components/ui";

async function createReader(id: string) {
  const { Html5Qrcode, Html5QrcodeSupportedFormats: F } = await import("html5-qrcode");
  return new Html5Qrcode(id, { verbose: false, formatsToSupport: [F.CODE_128, F.CODE_39, F.EAN_13, F.EAN_8, F.UPC_A, F.QR_CODE], useBarCodeDetectorIfSupported: true });
}

export function CameraScanner({ onCode }: { onCode: (code: string) => void }) {
  const id = `reader-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const reader = useRef<Html5Qrcode | null>(null);
  const done = useRef(false);
  const [running, setRunning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [cameras, setCameras] = useState<{ id: string; label: string }[]>([]);
  const [camera, setCamera] = useState("environment");
  const [error, setError] = useState("");

  const stop = useCallback(async () => {
    const r = reader.current; reader.current = null;
    if (r) { try { if (r.isScanning) await r.stop(); r.clear(); } catch { /* already stopped */ } }
    setRunning(false);
  }, []);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; void stop(); }; }, [stop]);

  async function start(selected = camera) {
    setError(""); setStarting(true); done.current = false;
    try {
      await stop();
      const r = await createReader(id);
      reader.current = r;
      const source = selected === "environment" || selected === "user" ? { facingMode: selected } : selected;
      await r.start(source, { fps: 10, qrbox: (w, h) => ({ width: Math.floor(w * 0.9), height: Math.floor(h * 0.5) }) },
        (text) => { if (done.current) return; done.current = true; navigator.vibrate?.(80); void stop().then(() => onCode(text)); },
        () => undefined);
      if (!alive.current) { reader.current = r; await stop(); return; } // left the page while starting
      setRunning(true);
      const { Html5Qrcode } = await import("html5-qrcode");
      setCameras(await Html5Qrcode.getCameras().catch(() => []));
    } catch (e) {
      await stop();
      const m = String(e);
      setError(/NotAllowed|Permission/i.test(m) ? "Camera permission was denied. Allow camera access in your browser settings, then retry."
        : /NotFound|no camera/i.test(m) ? "No camera was found. Upload a photo or type the code instead."
        : !window.isSecureContext ? "Camera scanning needs HTTPS (or localhost)." : "The camera could not be started. Close other apps using it and retry.");
    } finally { setStarting(false); }
  }

  return (
    <div className="space-y-3">
      <div className="relative min-h-64 overflow-hidden rounded-xl bg-navy">
        <div id={id} className="reader" />
        {running ? <div className="scanline pointer-events-none" aria-hidden /> : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center text-sm text-slate-300"><Camera className="size-8" aria-hidden />{starting ? "Starting camera…" : "Camera is off. Hold the barcode flat and well lit."}</div>
        )}
      </div>
      {error && <p role="alert" className="text-sm text-bad-fg">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {running ? <Button variant="outline" onClick={() => void stop()}>Stop camera</Button>
          : <Button loading={starting} onClick={() => void start()}>{error ? "Retry camera" : "Start camera"}</Button>}
        <label className="ml-auto flex items-center gap-2 text-sm"><SwitchCamera className="size-4" aria-hidden /><span className="sr-only">Camera</span>
          <Select className="w-44" value={camera} onChange={(e) => { setCamera(e.target.value); if (running) void start(e.target.value); }}>
            <option value="environment">Rear camera</option><option value="user">Front camera</option>
            {cameras.map((c) => <option key={c.id} value={c.id}>{c.label || "Camera"}</option>)}
          </Select>
        </label>
      </div>
    </div>
  );
}

export function ImageScanner({ onCode }: { onCode: (code: string) => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const id = `file-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  async function read(file?: File) {
    if (!file) return;
    setError("");
    if (!file.type.startsWith("image/") || file.size > 10_000_000) return setError("Choose an image file under 10 MB.");
    setBusy(true);
    try {
      const r = await createReader(id);
      const text = await r.scanFile(file, false);
      r.clear(); onCode(text);
    } catch { setError("No barcode was detected in that image. Try a sharper, straight-on photo with a white margin around the bars."); }
    finally { setBusy(false); }
  }
  return (
    <div className="space-y-3">
      <label className="flex min-h-48 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line p-6 text-center hover:border-primary">
        <ImageUp className="size-8 text-link" aria-hidden />
        <span className="font-medium">{busy ? "Reading barcode…" : "Choose a barcode image"}</span>
        <span className="text-sm text-muted">The image is read on your device and not uploaded.</span>
        <input type="file" accept="image/*" className="sr-only" disabled={busy} onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      <div id={id} className="hidden" />
      {error && <p role="alert" className="text-sm text-bad-fg">{error}</p>}
    </div>
  );
}
