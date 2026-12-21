import { useEffect } from "react";

/**
 * The KW Portfolio app always uses the light DIS theme (decision 2026-12-17):
 * browser/OS dark mode and the host's data-appearance are ignored, so cards, charts
 * and the page background always match. The template version followed dark mode.
 */
export function useAppTheme() {
    useEffect(() => {
        const root = document.documentElement;
        const forceLight = () => {
            if (root.classList.contains("dark")) root.classList.remove("dark");
        };
        forceLight();
        // A host may add the class later; take it off again.
        const observer = new MutationObserver(forceLight);
        observer.observe(root, { attributes: true, attributeFilter: ["class"] });
        return () => observer.disconnect();
    }, []);

    const isDark = false as const;
    const toggleTheme = () => {};
    return { isDark, toggleTheme };
}
