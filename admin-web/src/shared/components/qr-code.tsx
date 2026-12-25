import { encodeQrMatrix } from "../lib/qr-encoder";

export { encodeQrMatrix };

export function QrCodeSvg({
  value,
  size = 200,
  label = "QR code",
}: {
  value: string;
  size?: number;
  label?: string;
}) {
  let matrix: boolean[][];
  try {
    matrix = encodeQrMatrix(value);
  } catch (err) {
    return (
      <div className="qr-error" role="alert">
        {err instanceof Error ? err.message : "Unable to render QR code."}
      </div>
    );
  }
  const quiet = 4;
  const dim = matrix.length + quiet * 2;
  return (
    <svg
      role="img"
      aria-label={label}
      width={size}
      height={size}
      viewBox={`0 0 ${dim} ${dim}`}
      shapeRendering="crispEdges"
      className="qr-svg"
    >
      <rect width={dim} height={dim} fill="var(--qr-bg)" />
      {matrix.map((row, r) =>
        row.map((dark, c) =>
          dark ? (
            <rect
              key={`${r}-${c}`}
              x={c + quiet}
              y={r + quiet}
              width={1}
              height={1}
              fill="var(--qr-fg)"
            />
          ) : null,
        ),
      )}
    </svg>
  );
}
