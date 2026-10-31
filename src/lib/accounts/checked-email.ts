// Google and Apple sign someone in to the account with the same email address (src/auth.ts). That is only as good as the
// address: each says whether it has checked that the address is the person's, and one it has not checked proves
// nothing. (Apple says so in words; Google with true or false.)
export function emailWasChecked(profile: { email_verified?: unknown } | null | undefined): boolean {
  return profile?.email_verified === true || profile?.email_verified === "true";
}
