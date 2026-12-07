import { env } from "./_generated/server.js";

const ENV_HINT =
  "app.use(twilio, { env: { TWILIO_ACCOUNT_SID: app.env.TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN: app.env.TWILIO_AUTH_TOKEN } }) in convex/convex.config.ts";

const DEPRECATION_WARNING = `[twilio] Using credentials passed by the Twilio client, which is deprecated. Set TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN as component env instead: ${ENV_HINT}`;

export type Credentials = { account_sid: string; auth_token: string };

// Prefer the component's env vars. Fall back to the deprecated credentials
// forwarded by the client.
export function resolveCredentials(forwarded: {
  account_sid?: string;
  auth_token?: string;
}): Credentials {
  if (env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN) {
    return {
      account_sid: env.TWILIO_ACCOUNT_SID,
      auth_token: env.TWILIO_AUTH_TOKEN,
    };
  }
  if (forwarded.account_sid && forwarded.auth_token) {
    console.warn(DEPRECATION_WARNING);
    return {
      account_sid: forwarded.account_sid,
      auth_token: forwarded.auth_token,
    };
  }
  throw new Error(
    `TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN are not set. Pass them as component env: ${ENV_HINT}`,
  );
}

// Prefer the component's TWILIO_ACCOUNT_SID env var. Fall back to the
// deprecated account SID forwarded by the client.
export function resolveAccountSid(forwarded: string | undefined): string {
  if (env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN) {
    return env.TWILIO_ACCOUNT_SID;
  }
  if (forwarded) {
    console.warn(DEPRECATION_WARNING);
    return forwarded;
  }
  throw new Error(
    `TWILIO_ACCOUNT_SID is not set. Pass it as component env: ${ENV_HINT}`,
  );
}
