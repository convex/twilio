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

let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;
let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  // Start with no credentials anywhere, so each test chooses what the client
  // reads at construction and what the component sees as env.
  vi.stubEnv("TWILIO_ACCOUNT_SID", "");
  vi.stubEnv("TWILIO_AUTH_TOKEN", "");
  fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
    const account_sid = String(input).split("/Accounts/")[1].split("/")[0];
    return new Response(JSON.stringify(twilioMessage(account_sid)), {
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

  test("throws when only one of the component env vars is set", async () => {
    const twilio = new Twilio(app.components.twilio, {
      TWILIO_ACCOUNT_SID: ENV_SID,
      TWILIO_AUTH_TOKEN: OPTION_TOKEN,
    });
    vi.stubEnv("TWILIO_ACCOUNT_SID", ENV_SID);
    await expect(send(createTest(), twilio)).rejects.toThrow(
      "TWILIO_AUTH_TOKEN is not set in the twilio component's env",
    );

    vi.stubEnv("TWILIO_ACCOUNT_SID", "");
    vi.stubEnv("TWILIO_AUTH_TOKEN", ENV_TOKEN);
    await expect(send(createTest(), twilio)).rejects.toThrow(
      "TWILIO_ACCOUNT_SID is not set in the twilio component's env",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("throws when the client's account SID differs from the component env", async () => {
    // e.g. two clients for different accounts sharing one install.
    const other = new Twilio(app.components.twilio, {
      TWILIO_ACCOUNT_SID: OPTION_SID,
      TWILIO_AUTH_TOKEN: OPTION_TOKEN,
    });
    setComponentEnv(ENV_SID, ENV_TOKEN);
    const t = createTest();
    await expect(send(t, other)).rejects.toThrow(
      "One component install serves one Twilio account",
    );
    // Reads and webhook status updates check it too, rather than returning
    // the env account's messages.
    await expect(t.action((ctx) => other.list(ctx))).rejects.toThrow(
      "One component install serves one Twilio account",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("never includes the auth token in errors or warnings", async () => {
    const twilio = new Twilio(app.components.twilio, {
      TWILIO_ACCOUNT_SID: OPTION_SID,
      TWILIO_AUTH_TOKEN: OPTION_TOKEN,
    });
    setComponentEnv(ENV_SID, ENV_TOKEN);
    const error = await send(createTest(), twilio).catch((e: Error) => e);
    expect(String(error)).not.toContain(OPTION_TOKEN);
    expect(String(error)).not.toContain(ENV_TOKEN);
    for (const call of warn.mock.calls) {
      expect(String(call[0])).not.toContain(OPTION_TOKEN);
    }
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
