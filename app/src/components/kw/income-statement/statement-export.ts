import type { IncomeStatementData } from "@/components/kw/income-statement/data";
import { SECTION_LABEL } from "@/lib/kw/constants";
import { IS_TREE, UNMAPPED_TREE, type Section } from "@/lib/kw/dax";
import { exportTable, type ExportColumn, type ExportTable } from "@/lib/kw/export";
import { NO_AMOUNTS, type AccountRow, type Amounts } from "@/lib/kw/statement";

interface Row {
    section: string;
    line: string;
    account: string | null;
    amounts: Amounts;
}

/** Key of an open line; the accounts it shows are kept under it. */
export const lineKey = (code: string) => `${IS_TREE}|${code}`;

const COLUMNS: ExportColumn<Row>[] = [
    { label: "Section", value: (r) => r.section },
    { label: "Line", value: (r) => r.line },
    { label: "Account", value: (r) => r.account },
    { label: "Actual", kind: "amount", value: (r) => r.amounts.actual },
    { label: "Budget", kind: "amount", value: (r) => r.amounts.budget },
    { label: "Variance", kind: "amount", value: (r) => r.amounts.variance },
    { label: "Variance %", kind: "percent", value: (r) => r.amounts.variancePct },
];
const PRIOR_COLUMNS: ExportColumn<Row>[] = [
    { label: "Last year", kind: "amount", value: (r) => r.amounts.prior },
    { label: "Change", kind: "amount", value: (r) => r.amounts.change },
    { label: "Change %", kind: "percent", value: (r) => r.amounts.changePct },
];

/** The statement as the table shows it, with the accounts of the lines that are open. Last year only when the table has it. */
export function statementExport({ lines, totals, noi, hasPrior }: Pick<IncomeStatementData, "lines" | "totals" | "noi" | "hasPrior">, accounts: ReadonlyMap<string, AccountRow[]>): ExportTable {
    const opened = (key: string, section: string, line: string): Row[] =>
        (accounts.get(key) ?? []).map((a) => ({ section, line, account: `${a.code} · ${a.description}`, amounts: a }));
    const part = (s: Section): Row[] => {
        const { header, total } = SECTION_LABEL[s];
        return [
            ...lines[s].flatMap((l) => [{ section: header, line: l.description, account: null, amounts: l }, ...opened(lineKey(l.code), header, l.description)]),
            { section: header, line: total, account: null, amounts: totals[s] },
        ];
    };
    const rows = [
        ...part("Total revenue"),
        ...part("Total operating expenses"),
        { section: "NOI", line: "NOI", account: null, amounts: noi ?? NO_AMOUNTS },
        ...part("Total below the line"),
        { section: "Unmapped accounts", line: "Unmapped accounts", account: null, amounts: { ...NO_AMOUNTS, actual: noi?.unmapped ?? null } },
        ...opened(UNMAPPED_TREE, "Unmapped accounts", "Unmapped accounts"),
    ];
    return exportTable(hasPrior ? [...COLUMNS, ...PRIOR_COLUMNS] : COLUMNS, rows);
}
