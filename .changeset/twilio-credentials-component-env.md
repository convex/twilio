---
"@convex-dev/twilio": patch
---

Add optional `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN` component env vars.
When set, the component uses them in place of the credentials forwarded by the
client. The `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN` options on `Twilio` are
deprecated. Requires `convex` 1.43.0 or newer.

To migrate, bind the env vars in `convex/convex.config.ts`:

```ts
const app = defineApp({
  env: {
    TWILIO_ACCOUNT_SID: v.string(),
    TWILIO_AUTH_TOKEN: v.string(),
  },
});
app.use(twilio, {
  env: {
    TWILIO_ACCOUNT_SID: app.env.TWILIO_ACCOUNT_SID,
    TWILIO_AUTH_TOKEN: app.env.TWILIO_AUTH_TOKEN,
  },
});
```

Existing setups keep working: without the env vars, the component falls back to
the credentials passed by the client and logs a deprecation warning. Each
install serves one Twilio account, so a client passing a different account SID
throws; install the component once per account to use several.
