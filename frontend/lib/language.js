// Film files name languages with three-letter codes, some of them in an older variant.
const OLD = { fre: "fra", ger: "deu", chi: "zho", dut: "nld", gre: "ell", per: "fas", rum: "ron", cze: "ces", slo: "slk", ice: "isl", alb: "sqi", arm: "hye", baq: "eus", bur: "mya", geo: "kat", mac: "mkd", may: "msa", tib: "bod", wel: "cym" };
// "eng", "en" and "en-US" all become "en", so a choice carries over from one film to the next.
export function languageCode(code) {
  if (!code || /^(und|mis|zxx|mul)/.test(code)) return "";
  try { return new Intl.Locale(OLD[code] ?? code).language; } catch { return ""; }
}
export function languageName(code) {
  if (!languageCode(code)) return "";
  try { return new Intl.DisplayNames(["en"], { type: "language", fallback: "none" }).of(OLD[code] ?? code) ?? ""; } catch { return ""; }
}
