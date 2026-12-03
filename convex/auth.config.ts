/**
 * Accounts are handled by Clerk. Convex accepts Clerk's session token, which carries
 * `aud: "convex"` (set in the Clerk instance's session claims).
 */
export default {
  providers: [
    {
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN,
      applicationID: "convex",
    },
  ],
};
