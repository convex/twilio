# Changelog

## 0.2.4

### Patch Changes

- Add optional `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN` component env vars.
  When set, the component uses them in place of the credentials forwarded by the
  client. The `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN` options on `Twilio`
  are deprecated. Requires `convex` 1.43.0 or newer.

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

  Existing setups keep working: without the env vars, the component falls back
  to the credentials passed by the client and logs a deprecation warning.

## 0.2.3

### Patch Changes

- 166fa29: Return the registered component API from the `/test` helper, making
  it available to tests that use `defineTestApp`.

## 0.2.2

- Updates types for `ctx` arguments for better compatibility with Convex v1.41+

## 0.2.1

- Updates the schema for twilio's response changes, and makes the parsing more
  robust.

## 0.2.0

- Adds /test and /\_generated/component.js entrypoints
- Drops commonjs support
- Improves source mapping for generated files
- Changes to a statically generated component API
