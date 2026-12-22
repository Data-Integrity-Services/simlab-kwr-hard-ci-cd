// IMP-12 demo only (PR #25, never merged): a deliberate type error so "App checks" fails
// and the required check blocks the merge. PR #25 is closed afterwards.
export const ciDemoFailing: number = "this is not a number";
