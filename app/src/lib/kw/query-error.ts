import type { SemanticModelQueryFailure } from "@/lib/semantic-model-errors";

export const NO_PERMISSION = "You do not have permission to see this data. Ask the app owner for access.";
export const SIGN_IN_ENDED = "Your sign-in has ended. Reload the page and sign in again.";

/** Power BI answers "not found" for a model the user may not open. */
const NO_PERMISSION_CODE = /NotAuthorized|EntityNotFound|Forbidden|InsufficientPermission|AccessDenied/i;

/** A plain sentence for a refused user, otherwise the category and message of the failed query. */
export function queryErrorText(error: SemanticModelQueryFailure): string {
    const said = [error.code, error.message, error.details].filter(Boolean).join(" ");
    if (error.httpStatus === 403 || error.code === "403" || NO_PERMISSION_CODE.test(said)) return NO_PERMISSION;
    if (error.httpStatus === 401 || error.code === "401") return SIGN_IN_ENDED;
    return `${error.category}: ${error.message}`;
}
