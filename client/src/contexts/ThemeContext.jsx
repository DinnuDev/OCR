import { createContext, useCallback, useContext, useEffect, useState } from "react";

const ThemeContext = createContext({ isDark: true, toggleTheme: () => {}, setTheme: () => {} });

export function ThemeProvider({ children }) {
  const [isDark, setIsDarkRaw] = useState(() => {
    try {
      const saved = localStorage.getItem("ocr-theme");
      return saved !== null ? saved === "dark" : true; // dark by default
    } catch {
      return true;
    }
  });

  const setTheme = useCallback((dark) => {
    setIsDarkRaw(dark);
    try { localStorage.setItem("ocr-theme", dark ? "dark" : "light"); } catch {}
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
  }, [isDark]);

  // Apply immediately on mount
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <ThemeContext.Provider value={{ isDark, toggleTheme: () => setTheme(!isDark), setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);
