import "server-only";

// The caller must supply the authenticated context returned by getOfficeDb().
// An additional office admin does not automatically participate in the pilot.
export function canSeeSalesBrief(user) {
  const owner = process.env.EDDY_SALES_BRIEF_OWNER_ID;
  return process.env.EDDY_SALES_BRIEF_ENABLED === "true" &&
    Boolean(owner?.trim()) && user?.id === owner && user.is_anonymous !== true;
}
