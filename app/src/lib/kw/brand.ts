/**
 * The one place for the brand: name, logo and colours. To rebrand, change only this file.
 *
 * Colours reach the page as CSS variables (applyBrand sets them, global.css maps its tokens to them)
 * and the charts through COLOURS in constants.ts. Meaning colours (favourable, unfavourable, caution and
 * the DEV/TEST stripes) are not brand colours and stay in global.css and constants.ts.
 */
export const BRAND = {
    name: "KW Portfolio",
    /** Shown when the sidebar is collapsed and there is no logo. */
    shortName: "KW",
    tagline: "SimLab · Data Integrity Services",
    /**
     * Logo slot. While null, the name is shown as text. To use a logo: put the file in src/assets/,
     * `import logo from "@/assets/logo.svg"` above, and set `logo` here. It sits on the dark sidebar.
     */
    logo: null as string | null,
    colours: {
        /** Sidebar, titles, primary buttons. */
        navy: "#0b2341",
        /** Chosen page in the sidebar. */
        "navy-active": "#1d3a66",
        /** Hover, and the main chart series (actual). */
        "navy-mid": "#22406e",
        "sidebar-line": "#16315a",
        "sidebar-text": "#e3ecf6",
        /** Links and focus rings. */
        accent: "#2a6fdb",
        /** Second chart series; the same yellow as the DEV bar. */
        yellow: "#f59e0b",
        /** Budget, comparison and "not known" series. */
        grey: "#7b8594",
        "muted-text": "#5b6b82",
        page: "#f4f6f9",
        line: "#e3e8ef",
        "input-line": "#c9d6ea",
    },
} as const;

/** Sets --brand-<name> on the document. Runs once, before the first render. */
export function applyBrand(root: HTMLElement = document.documentElement): void {
    for (const [name, value] of Object.entries(BRAND.colours)) root.style.setProperty(`--brand-${name}`, value);
}
