export function ownerUpiUri(vpa: string, shop: string) {
  const id = vpa.trim();
  if (!/^[A-Za-z0-9._-]{2,64}@[A-Za-z0-9.-]{2,64}$/.test(id) || id.length > 128 || !shop.trim()) return null;
  const start = "upi://pay?pa=" + encodeURIComponent(id) + "&pn=";
  let name = "";
  for (const char of Array.from(shop.trim()).slice(0,50)) {
    const next = name + encodeURIComponent(char);
    if (start.length + next.length + 7 > 270) break;
    name = next;
  }
  return start + name + "&cu=INR";
}
