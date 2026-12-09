// Test-only: like clerk-stub-auth.cjs but currentUser() also returns an email (env TEST_EMAIL), for routes that need the signed-in user's email (checkout).
const Module = require('module');
const orig = Module._load;
Module._load = function (req, ...rest) {
  if (req === '@clerk/nextjs/server') {
    return {
      clerkClient: async () => ({ users: { getUser: async () => ({ publicMetadata: {} }) } }),
      auth: async () => ({ userId: process.env.TEST_CLERK_ID || null }),
      currentUser: async () => (process.env.TEST_CLERK_ID ? { emailAddresses: [{ id: 'e1', emailAddress: process.env.TEST_EMAIL }], primaryEmailAddressId: 'e1' } : null),
    };
  }
  return orig.call(this, req, ...rest);
};
