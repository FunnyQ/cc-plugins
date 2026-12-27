// Storage can be blocked by the browser, and a preference is never worth a broken page.
export function readPref(name, fallback) {
  try {
    return localStorage.getItem(`cockpit.${name}`) ?? fallback;
  } catch {
    return fallback;
  }
}

export function writePref(name, value) {
  try {
    localStorage.setItem(`cockpit.${name}`, value);
  } catch {}
}
