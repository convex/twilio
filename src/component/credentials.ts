import { env } from "./_generated/server.js";

const ENV_HINT =
  "app.use(twilio, { env: { TWILIO_ACCOUNT_SID: app.env.TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN: app.env.TWILIO_AUTH_TOKEN } }) in convex/convex.config.ts";

export type Credentials = { account_sid: string; auth_token: string };

/**
 * Resolve the Twilio credentials for a request that calls the Twilio API.
 *
 * The component's TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN env vars are used
 * together: if either is set, both must be, and the values forwarded by the
 * client are ignored (apart from checking the account SID matches). If neither
 * is set, the deprecated values forwarded by the client are used, with a
 * warning.
 */
export function resolveCredentials(forwarded: {
  account_sid?: string;
  auth_token?: string;
}): Credentials {
  if (env.TWILIO_ACCOUNT_SID || env.TWILIO_AUTH_TOKEN) {
    const account_sid = resolveAccountSid(forwarded.account_sid);
    if (!env.TWILIO_AUTH_TOKEN) {
      throw new Error(
        `TWILIO_AUTH_TOKEN is not set in the twilio component's env, but TWILIO_ACCOUNT_SID is. Pass both: ${ENV_HINT}`,
      );
    }
    return { account_sid, auth_token: env.TWILIO_AUTH_TOKEN };
  }
  if (forwarded.account_sid && forwarded.auth_token) {
    console.warn(
      `[twilio] Using the credentials passed by the Twilio client, which is deprecated. Set TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN as component env instead: ${ENV_HINT}`,
    );
    return {
      account_sid: forwarded.account_sid,
      auth_token: forwarded.auth_token,
    };
  }
  throw new Error(
    `TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN are not set. Pass them as component env: ${ENV_HINT}`,
  );
}

/**
 * Resolve the Twilio account SID that scopes reads and writes of stored
 * messages and phone numbers.
 *
 * Prefers the component's TWILIO_ACCOUNT_SID env var. If the client also
 * forwards an account SID, it must match: one component install serves one
 * Twilio account.
 */
export function resolveAccountSid(forwarded: string | undefined): string {
  const fromEnv = env.TWILIO_ACCOUNT_SID;
  if (fromEnv) {
    if (forwarded && forwarded !== fromEnv) {
      throw new Error(
        `The Twilio client was given account SID ${abbreviate(forwarded)}, but this twilio component's TWILIO_ACCOUNT_SID env is ${abbreviate(fromEnv)}. One component install serves one Twilio account. To use several accounts, install the component once per account with its own env, e.g. app.use(twilio, { name: "twilioOther", env: { ... } }), and pass components.twilioOther to that Twilio client.`,
      );
    }
    return fromEnv;
  }
  if (env.TWILIO_AUTH_TOKEN) {
    throw new Error(
      `TWILIO_ACCOUNT_SID is not set in the twilio component's env, but TWILIO_AUTH_TOKEN is. Pass both: ${ENV_HINT}`,
    );
  }
  if (forwarded) {
    return forwarded;
  }
  throw new Error(
    `TWILIO_ACCOUNT_SID is not set. Pass it as component env: ${ENV_HINT}`,
  );
}

function abbreviate(sid: string) {
  return sid.length > 8 ? `${sid.slice(0, 6)}…` : sid;
}
