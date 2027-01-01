import "server-only";

// Callers must authenticate through requireOfficeUser/getOfficeDb first.
// Reuse the designated owner identity, never a pilot's enabled switch.
export function canManageLaunch(user) {
  const owners = [process.env.EDDY_SALES_BRIEF_OWNER_ID, process.env.EDDY_RETENTION_OWNER_ID]
    .filter(id => Boolean(id?.trim()));
  return Boolean(user?.email && user.id && user.is_anonymous !== true && owners.length &&
    owners.every(id => id === user.id));
}
