import { useEffect, useRef, useState } from "react";

const prefix = "EMIGUARD:REG:1:";
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function enrollmentReference(input: string) {
  const text = input.trim();
  const value = text.startsWith(prefix) ? text.slice(prefix.length) : text;
  return uuid.test(value) ? value.toLowerCase() : null;
}

export function EnrollmentScan({ busy }: { busy: boolean }) {
  const [reference, setReference] = useState("");
  const [camera, setCamera] = useState(false);
  const [message, setMessage] = useState("");
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const preview = video.current;
    if (!camera || !preview) return;
    let stopped = false;
    let stream: MediaStream | undefined;
    let interval: number | undefined;
    const context = document.createElement("canvas").getContext("2d", {
      willReadFrequently: true,
    });
    async function start() {
      if (!navigator.mediaDevices || !context || !preview) {
        throw new Error("Camera unavailable");
      }
      const { default: jsQR } = await import("jsqr");
      if (stopped) return;
      const incoming = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      if (stopped) {
        incoming.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = incoming;
      preview.srcObject = stream;
      await preview.play();
      if (stopped) return;
      interval = window.setInterval(() => {
        if (preview.readyState < 2 || !preview.videoWidth) return;
        const width = Math.min(640, preview.videoWidth);
        const height = Math.max(1, Math.round(width * preview.videoHeight / preview.videoWidth));
        if (context.canvas.width !== width) context.canvas.width = width;
        if (context.canvas.height !== height) context.canvas.height = height;
        context.drawImage(preview, 0, 0, width, height);
        const image = context.getImageData(0, 0, width, height);
        const qr = jsQR(image.data, width, height, { inversionAttempts: "dontInvert" });
        if (!qr) return;
        const found = qr.data.startsWith(prefix) && enrollmentReference(qr.data);
        if (found) {
          setReference(found);
          setMessage("Registration QR scanned. Open the registration to review its details.");
          setCamera(false);
        } else {
          setMessage("Use the registration QR shown by EMIGuard on Android.");
        }
      }, 250);
    }
    void start().catch(() => {
      if (stopped) return;
      setCamera(false);
      setMessage("The camera could not start. Paste the registration reference instead.");
    });
    return () => {
      stopped = true;
      window.clearInterval(interval);
      stream?.getTracks().forEach((track) => track.stop());
      preview.srcObject = null;
    };
  }, [camera]);

  return <>
    <p>Scan the QR on Android’s registration confirmation, or paste the registration reference.</p>
    {camera && <video ref={video} muted playsInline aria-label="Registration QR camera preview"
      style={{ maxWidth: "100%", maxHeight: 240, background: "#111" }} />}
    <button type="button" className="outline" disabled={busy} onClick={() => {
      setMessage("");
      setCamera(!camera);
    }}>{camera ? "Stop camera" : "Scan registration QR"}</button>
    {message && <p role="status">{message}</p>}
    <label>Registration reference
      <input name="registration" value={reference} onChange={(event) => setReference(event.target.value)}
        required autoComplete="off" spellCheck={false} maxLength={64} />
    </label>
  </>;
}
