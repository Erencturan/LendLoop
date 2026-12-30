const authConfig = {
  providers: [
    {
      // Configure CLERK_JWT_ISSUER_DOMAIN in your Convex deployment environment variables.
      // Obtained from Clerk Dashboard -> JWT Templates -> "convex" template.
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN ?? "",
      applicationID: "convex",
    },
  ],
};

export default authConfig;
