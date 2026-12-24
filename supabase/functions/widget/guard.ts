// Last check against made-up figures: every price, percentage or longer number in an answer must appear in the
// material, in the visitor's question, or be a small multiple of one of its figures (3 branches x the branch price).
// Text goes out sentence by sentence, so a sentence with an unknown figure never reaches the visitor.
const digits = (t: string) => t.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
const figures = (t: string) => (digits(t).match(/\d[\d,]*(?:\.\d+)*\s?[%٪]?/g) ?? []).map((n) => n.replace(/[,\s]/g, "").replace("٪", "%"));

export function makeGuard(known: string) {
  const seen = new Set(figures(known).flatMap((n) => [n, n.replace("%", "")]));
  const amounts = [...seen].filter((n) => /^\d{3,7}$/.test(n)).map(Number);
  const supported = (n: string) => {
    if (seen.has(n)) return true;
    if (n.endsWith("%")) return false;
    if (n.length < 3) return true; // counts and list numbers
    const v = Number(n);
    return amounts.some((a) => a >= 1000 && v % a === 0 && v / a <= 36);
  };
  let buffer = "";
  return {
    blocked: "",
    // Returns the text that is safe to send now.
    push(text: string, last = false): string {
      if (this.blocked) return "";
      buffer += text;
      let out = "";
      for (;;) {
        const m = buffer.match(/(?:[.!?۔؟]["')]?\s|\n)/);
        const end = m ? m.index! + m[0].length : last ? buffer.length : 0;
        if (!end) return out;
        const part = buffer.slice(0, end);
        const bad = figures(part).find((n) => !supported(n));
        if (bad) {
          this.blocked = bad;
          return out;
        }
        out += part;
        buffer = buffer.slice(end);
        if (!buffer) return out;
      }
    },
  };
}
