import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { defineSchema } from "convex/server";
import { defineTestApp } from "convex-test";
import { Twilio } from "./index.js";
import twilioTest from "../test.js";

// The client refuses to load outside the Convex runtime.
vi.hoisted(() => {
  (globalThis as { Convex?: unknown }).Convex ??= {};
});

const app = defineTestApp({
  schema: defineSchema({}),
  components: { twilio: twilioTest },
});
const { createTest } = app.defineModules({});

const ENV_SID = "AC_env_account";
const ENV_TOKEN = "env-token";
const OPTION_SID = "AC_option_account";
const OPTION_TOKEN = "option-token";

// A Twilio message response for `account_sid`.
function twilioMessage(account_sid: string, sid = "SM123") {
  return {
    account_sid,
    api_version: "2010-04-01",
    body: "Hello",
    date_created: "Thu, 03 Dec 2026 00:00:00 +0000",
    date_sent: null,
    date_updated: null,
    direction: "outbound-api",
    error_code: null,
    error_message: null,
    from: "+15550000000",
    messaging_service_sid: null,
    num_media: "0",
    num_segments: "1",
    price: null,
    price_unit: "USD",
    sid,
    status: "queued",
    subresource_uris: { media: "/media.json" },
    to: "+15551111111",
    uri: `/2010-04-01/Accounts/${account_sid}/Messages/${sid}.json`,
  };
}

// A Twilio incoming phone number response for `account_sid`.
function twilioPhoneNumber(account_sid: string, sid = "PN123") {
  return {
    account_sid,
    address_requirements: "none",
    address_sid: null,
    api_version: "2010-04-01",
    beta: false,
    bundle_sid: null,
    capabilities: { fax: false, mms: true, sms: true, voice: true },
    date_created: "Thu, 03 Dec 2026 00:00:00 +0000",
    date_updated: "Thu, 03 Dec 2026 00:00:00 +0000",
    emergency_address_sid: null,
    emergency_address_status: "unregistered",
    emergency_status: "Inactive",
    friendly_name: "(555) 000-0000",
    identity_sid: null,
    origin: "twilio",
    phone_number: "+15550000000",
    sid,
    sms_application_sid: "",
    sms_fallback_method: "POST",
    sms_fallback_url: "",
    sms_method: "POST",
    sms_url: "",
    status: "in-use",
    status_callback: "",
    status_callback_method: "POST",
    subresource_uris: { assigned_add_ons: "/AssignedAddOns.json" },
    trunk_sid: null,
    uri: `/2010-04-01/Accounts/${account_sid}/IncomingPhoneNumbers/${sid}.json`,
    voice_application_sid: "",
    voice_caller_id_lookup: false,
    voice_fallback_method: "POST",
    voice_fallback_url: "",
    voice_method: "POST",
    voice_url: "",
  };
}

let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;
let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  // Start with no credentials anywhere, so each test chooses what the client
  // reads at construction and what the component sees as env.
  vi.stubEnv("TWILIO_ACCOUNT_SID", "");
  vi.stubEnv("TWILIO_AUTH_TOKEN", "");
  fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
    const url = String(input);
    const account_sid = url.split("/Accounts/")[1].split("/")[0];
    const body = url.includes("/IncomingPhoneNumbers/")
      ? twilioPhoneNumber(account_sid)
      : twilioMessage(account_sid);
    return new Response(JSON.stringify(body), {
      status: 201,
      headers: { "Content-Type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function setComponentEnv(sid: string, token: string) {
  vi.stubEnv("TWILIO_ACCOUNT_SID", sid);
  vi.stubEnv("TWILIO_AUTH_TOKEN", token);
}

async function send(t: ReturnType<typeof createTest>, twilio: Twilio<any>) {
  return t.action((ctx) =>
    twilio.sendMessage(ctx, {
      from: "+15550000000",
      to: "+15551111111",
      body: "Hello",
    }),
  );
}

function sentRequest() {
  expect(fetchMock).toHaveBeenCalledOnce();
  const [url, init] = fetchMock.mock.calls[0];
  const auth = (init!.headers as Record<string, string>).Authorization;
  return { url: String(url), auth: atob(auth.replace(/^Basic /, "")) };
}

const deprecationWarning = expect.stringContaining(
  "Set TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN as component env",
);

describe("Twilio credentials", () => {
  test("uses the component env when the client has no credentials", async () => {
    // Construct the client before setting the env, so it has nothing to
    // forward.
    const twilio = new Twilio(app.components.twilio, {});
    setComponentEnv(ENV_SID, ENV_TOKEN);
    const t = createTest();
    await send(t, twilio);
    const { url, auth } = sentRequest();
    expect(url).toContain(`/Accounts/${ENV_SID}/Messages.json`);
    expect(auth).toBe(`${ENV_SID}:${ENV_TOKEN}`);
    expect(warn).not.toHaveBeenCalled();
    // Reads are scoped to the env account.
    expect(await t.action((ctx) => twilio.list(ctx))).toHaveLength(1);
  });

  test("uses the component env when the client forwards the same SID", async () => {
    // The usual upgrade: the app binds its deployment env vars into the
    // component, and the client still reads them from process.env.
    setComponentEnv(ENV_SID, ENV_TOKEN);
    const twilio = new Twilio(app.components.twilio, {});
    expect(twilio.accountSid).toBe(ENV_SID);
    await send(createTest(), twilio);
    expect(sentRequest().auth).toBe(`${ENV_SID}:${ENV_TOKEN}`);
    expect(warn).not.toHaveBeenCalled();
  });

  test("prefers the component env's auth token over the deprecated option", async () => {
    setComponentEnv(ENV_SID, ENV_TOKEN);
    const twilio = new Twilio(app.components.twilio, {
      TWILIO_ACCOUNT_SID: ENV_SID,
      TWILIO_AUTH_TOKEN: OPTION_TOKEN,
    });
    await send(createTest(), twilio);
    expect(sentRequest().auth).toBe(`${ENV_SID}:${ENV_TOKEN}`);
    expect(warn).not.toHaveBeenCalled();
  });

  test("falls back to the forwarded credentials with a warning", async () => {
    const twilio = new Twilio(app.components.twilio, {
      TWILIO_ACCOUNT_SID: OPTION_SID,
      TWILIO_AUTH_TOKEN: OPTION_TOKEN,
    });
    const t = createTest();
    await send(t, twilio);
    const { url, auth } = sentRequest();
    expect(url).toContain(`/Accounts/${OPTION_SID}/Messages.json`);
    expect(auth).toBe(`${OPTION_SID}:${OPTION_TOKEN}`);
    expect(warn).toHaveBeenCalledWith(deprecationWarning);
    expect(await t.action((ctx) => twilio.list(ctx))).toHaveLength(1);
  });

  test("upgrade without binding the env: forwards from the app's process.env", async () => {
    // The app sets the deployment env vars and passes no options, so the
    // client reads them at construction...
    setComponentEnv(OPTION_SID, OPTION_TOKEN);
    const twilio = new Twilio(app.components.twilio, {});
    // ...but convex.config.ts doesn't bind them, so the component's env is
    // empty.
    setComponentEnv("", "");
    await send(createTest(), twilio);
    expect(sentRequest().auth).toBe(`${OPTION_SID}:${OPTION_TOKEN}`);
    expect(warn).toHaveBeenCalledWith(deprecationWarning);
  });

  test("reads that fall back to the forwarded SID warn too", async () => {
    const twilio = new Twilio(app.components.twilio, {
      TWILIO_ACCOUNT_SID: OPTION_SID,
    });
    expect(await createTest().action((ctx) => twilio.list(ctx))).toEqual([]);
    expect(warn).toHaveBeenCalledWith(deprecationWarning);
  });

  test("with only TWILIO_ACCOUNT_SID bound, sends and reads use the same account", async () => {
    const twilio = new Twilio(app.components.twilio, {
      TWILIO_ACCOUNT_SID: OPTION_SID,
      TWILIO_AUTH_TOKEN: OPTION_TOKEN,
    });
    vi.stubEnv("TWILIO_ACCOUNT_SID", ENV_SID);
    const t = createTest();
    await send(t, twilio);
    expect(sentRequest().auth).toBe(`${OPTION_SID}:${OPTION_TOKEN}`);
    expect(await t.action((ctx) => twilio.list(ctx))).toHaveLength(1);
    // The status webhook finds the message under the same account.
    await t.mutation(app.components.twilio.messages.updateStatus, {
      account_sid: OPTION_SID,
      sid: "SM123",
      status: "delivered",
    });
    expect(
      await t.action((ctx) => twilio.getMessageBySid(ctx, { sid: "SM123" })),
    ).toMatchObject({ status: "delivered" });
  });

  test("the constructor doesn't throw without credentials", () => {
    expect(() => new Twilio(app.components.twilio, {})).not.toThrow();
  });

  test("throws when no credentials are set anywhere", async () => {
    const twilio = new Twilio(app.components.twilio, {});
    const t = createTest();
    await expect(send(t, twilio)).rejects.toThrow(
      "TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN are not set",
    );
    await expect(t.action((ctx) => twilio.list(ctx))).rejects.toThrow(
      "TWILIO_ACCOUNT_SID is not set",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("prefers the component env over a different forwarded account", async () => {
    // e.g. the README's multi-account setup, where a second install's client
    // still reads the app-wide TWILIO_ACCOUNT_SID from process.env.
    const other = new Twilio(app.components.twilio, {
      TWILIO_ACCOUNT_SID: OPTION_SID,
      TWILIO_AUTH_TOKEN: OPTION_TOKEN,
    });
    setComponentEnv(ENV_SID, ENV_TOKEN);
    const t = createTest();
    await send(t, other);
    expect(sentRequest().auth).toBe(`${ENV_SID}:${ENV_TOKEN}`);
    expect(await t.action((ctx) => other.list(ctx))).toHaveLength(1);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("registerIncomingSmsHandler", () => {
  async function register(
    t: ReturnType<typeof createTest>,
    twilio: Twilio<any>,
  ) {
    await t.action((ctx) =>
      twilio.registerIncomingSmsHandler(ctx, { sid: "PN123" }),
    );
  }

  function requests() {
    return fetchMock.mock.calls.map(([url, init]) => ({
      url: String(url),
      method: init!.method,
      auth: atob(
        (init!.headers as Record<string, string>).Authorization.replace(
          /^Basic /,
          "",
        ),
      ),
    }));
  }

  test("uses the component env to fetch, store and update the number", async () => {
    const twilio = new Twilio(app.components.twilio, {});
    setComponentEnv(ENV_SID, ENV_TOKEN);
    const t = createTest();
    await register(t, twilio);
    // Not stored yet: fetched from Twilio, then updated.
    expect(requests()).toEqual([
      {
        url: expect.stringContaining(
          `/Accounts/${ENV_SID}/IncomingPhoneNumbers/PN123.json`,
        ),
        method: "GET",
        auth: `${ENV_SID}:${ENV_TOKEN}`,
      },
      {
        url: expect.stringContaining(
          `/Accounts/${ENV_SID}/IncomingPhoneNumbers/PN123.json`,
        ),
        method: "POST",
        auth: `${ENV_SID}:${ENV_TOKEN}`,
      },
    ]);
    expect(warn).not.toHaveBeenCalled();

    // Stored now, under the env account: only the update is sent.
    fetchMock.mockClear();
    await register(t, twilio);
    expect(requests().map((r) => r.method)).toEqual(["POST"]);
  });

  test("falls back to the forwarded credentials with a warning", async () => {
    const twilio = new Twilio(app.components.twilio, {
      TWILIO_ACCOUNT_SID: OPTION_SID,
      TWILIO_AUTH_TOKEN: OPTION_TOKEN,
    });
    await register(createTest(), twilio);
    expect(requests().map((r) => r.auth)).toEqual([
      `${OPTION_SID}:${OPTION_TOKEN}`,
      `${OPTION_SID}:${OPTION_TOKEN}`,
    ]);
    expect(warn).toHaveBeenCalledWith(deprecationWarning);
  });
});

describe("upgrade", () => {
  test("messages stored before the upgrade are found through the env SID", async () => {
    const t = createTest();
    // A row as older versions stored it: account_sid comes from Twilio's
    // response, not from the client.
    const old = new Twilio(app.components.twilio, {
      TWILIO_ACCOUNT_SID: ENV_SID,
      TWILIO_AUTH_TOKEN: ENV_TOKEN,
    });
    await send(t, old);

    setComponentEnv(ENV_SID, ENV_TOKEN);
    const twilio = new Twilio(app.components.twilio, {});
    const messages = await t.action((ctx) => twilio.list(ctx));
    expect(messages.map((m) => m.sid)).toEqual(["SM123"]);
    expect(
      await t.action((ctx) => twilio.getMessageBySid(ctx, { sid: "SM123" })),
    ).toMatchObject({ account_sid: ENV_SID });
  });

  test("old-style calls with required credential args still validate", async () => {
    // Callers (and queued jobs) from older versions always pass both args.
    setComponentEnv(ENV_SID, ENV_TOKEN);
    const t = createTest();
    await t.action(app.components.twilio.messages.create, {
      account_sid: ENV_SID,
      auth_token: "old-token",
      from: "+15550000000",
      to: "+15551111111",
      body: "Hello",
      status_callback: "https://example.convex.site/twilio/message-status",
    });
    expect(sentRequest().auth).toBe(`${ENV_SID}:${ENV_TOKEN}`);
  });
});
