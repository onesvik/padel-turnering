export type Theme = "auto" | "light" | "dark";

const key = "padel-theme";

export function getTheme(): Theme {
  try {
    const t = localStorage.getItem(key);
    return t === "light" || t === "dark" ? t : "auto";
  } catch {
    return "auto";
  }
}

export function applyTheme(theme: Theme = getTheme()) {
  if (theme === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

/** The theme on screen right now: "auto" resolved against the system setting. */
export const shownTheme = (): "light" | "dark" => {
  const t = getTheme();
  if (t !== "auto") return t;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
};

export function setTheme(theme: Theme) {
  try {
    localStorage.setItem(key, theme);
  } catch {
    // Private mode: the choice just doesn't stick.
  }
  applyTheme(theme);
}

// Other windows (the TV view) follow when the theme changes.
window.addEventListener("storage", (e) => e.key === key && applyTheme());
