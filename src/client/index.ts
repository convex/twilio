// This file is for thick component clients and helpers that run

import {
  createFunctionHandle,
  type Expand,
  type FunctionReference,
  type GenericActionCtx,
  type GenericDataModel,
  type GenericMutationCtx,
  type GenericQueryCtx,
  httpActionGeneric,
  HttpRouter,
} from "convex/server";
import type { Infer } from "convex/values";
import schema from "../component/schema.js";
import type { ComponentApi } from "../component/_generated/component.js";

export const messageValidator = schema.tables.messages.validator;
export type Message = Infer<typeof messageValidator>;

export type MessageHandler = FunctionReference<
  "mutation",
  "internal",
  { message: Message }
>;

export class Twilio<
  From extends { defaultFrom?: string } | Record<string, never>,
> {
  // @deprecated Set `TWILIO_ACCOUNT_SID` as component env instead.
  public readonly accountSid: string | undefined;
  // @deprecated Set `TWILIO_AUTH_TOKEN` as component env instead.
  public readonly authToken: string | undefined;
  public readonly httpPrefix: string;
  public readonly defaultFrom?: From["defaultFrom"];
  public incomingMessageCallback?: MessageHandler;
  public defaultOutgoingMessageCallback?: MessageHandler;

  constructor(
    public componentApi: ComponentApi,
    options: {
      /**
       * @deprecated Pass `TWILIO_ACCOUNT_SID` to the component as an env var
       * instead: `app.use(twilio, { env: { TWILIO_ACCOUNT_SID: app.env.TWILIO_ACCOUNT_SID, ... } })`
       * in `convex/convex.config.ts`.
       */
      TWILIO_ACCOUNT_SID?: string;
      /**
       * @deprecated Pass `TWILIO_AUTH_TOKEN` to the component as an env var
       * instead: `app.use(twilio, { env: { TWILIO_AUTH_TOKEN: app.env.TWILIO_AUTH_TOKEN, ... } })`
       * in `convex/convex.config.ts`.
       */
      TWILIO_AUTH_TOKEN?: string;
      httpPrefix?: string;
      incomingMessageCallback?: MessageHandler;
      defaultOutgoingMessageCallback?: MessageHandler;
    } & From,
  ) {
    // Deprecated: forwarded to the component as a fallback for when its
    // TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN env vars are not set.
    this.accountSid =
      options?.TWILIO_ACCOUNT_SID ||
      process.env.TWILIO_ACCOUNT_SID ||
      undefined;
    this.authToken =
      options?.TWILIO_AUTH_TOKEN || process.env.TWILIO_AUTH_TOKEN || undefined;
    this.defaultFrom = options.defaultFrom;
    this.httpPrefix = options?.httpPrefix ?? "/twilio";
    this.incomingMessageCallback = options?.incomingMessageCallback;
    this.defaultOutgoingMessageCallback =
      options?.defaultOutgoingMessageCallback;
  }

  // The deprecated values forwarded to the component, omitting unset ones.
  private forwardedAccountSid() {
    return this.accountSid ? { account_sid: this.accountSid } : {};
  }
  private forwardedCredentials() {
    return {
      ...this.forwardedAccountSid(),
      ...(this.authToken ? { auth_token: this.authToken } : {}),
    };
  }

  /**
   * Registers the routes for handling Twilio message status and incoming messages.
   *
   * @param http - The HTTP router to register routes on.
   */
  registerRoutes(http: HttpRouter) {
    http.route({
      path: this.httpPrefix + "/message-status",
      method: "POST",
      handler: httpActionGeneric(async (ctx, request) => {
        const requestValues = new URLSearchParams(await request.text());
        const sid = requestValues.get("MessageSid");
        const status = requestValues.get("MessageStatus");

        if (sid && status) {
          await ctx.runMutation(this.componentApi.messages.updateStatus, {
            ...this.forwardedAccountSid(),
            sid: sid ?? "",
            status: status ?? "",
          });
        } else {
          console.log(`Invalid request: ${requestValues}`);
        }
        return new Response(null, { status: 200 });
      }),
    });

    http.route({
      path: this.httpPrefix + "/incoming-message",
      method: "POST",
      handler: httpActionGeneric(async (ctx, request) => {
        const requestValues = new URLSearchParams(await request.text());
        console.log(requestValues);
        await ctx.runAction(
          this.componentApi.messages.getFromTwilioBySidAndInsert,
          {
            ...this.forwardedCredentials(),
            sid: requestValues.get("SmsSid") ?? "",
            incomingMessageCallback:
              this.incomingMessageCallback &&
              (await createFunctionHandle(this.incomingMessageCallback)),
          },
        );

        const emptyResponseTwiML = `
<?xml version="1.0" encoding="UTF-8"?>
<Response></Response>`;

        return new Response(emptyResponseTwiML, {
          status: 200,
          headers: {
            "Content-Type": "application/xml",
          },
        });
      }),
    });
  }
  /**
   * Sends a message using the Twilio API.
   *
   * @param ctx - A Convex context for running the action.
   * @param args - The arguments for sending the message.
   * @param args.to - The recipient's phone number e.g. +14151234567.
   * @param args.body - The body of the message.
   * @param args.callback - An optional callback function to be called after successfully sending.
   * @param args.from - The sender's phone number. If not provided, the default from number is used.
   * @throws {Error} If the from number is missing and no default from number is set.
   * @returns A promise that resolves with the result of the message creation action.
   */
  async sendMessage(
    ctx: ActionCtx,
    args: Expand<
      {
        to: string;
        body: string;
        callback?: MessageHandler;
      } & (From["defaultFrom"] extends string
        ? { from?: string }
        : { from: string })
    >,
  ) {
    const from = args.from ?? this.defaultFrom;
    if (!from) {
      throw new Error("Missing from number");
    }
    return ctx.runAction(this.componentApi.messages.create, {
      from,
      to: args.to,
      body: args.body,
      ...this.forwardedCredentials(),
      status_callback:
        process.env.CONVEX_SITE_URL + this.httpPrefix + "/message-status",
      callback: args.callback
        ? await createFunctionHandle(args.callback)
        : this.defaultOutgoingMessageCallback &&
          (await createFunctionHandle(this.defaultOutgoingMessageCallback)),
    });
  }

  /**
   * Registers an incoming SMS handler for a Twilio phone number.
   *
   * @param ctx - The Convex function context.
   * @param args - The arguments for registering the SMS handler.
   * @param args.sid - The SID of the phone number to update.
   * @returns A promise that resolves with the result of the action.
   */
  async registerIncomingSmsHandler(ctx: ActionCtx, args: { sid: string }) {
    return ctx.runAction(this.componentApi.phone_numbers.updateSmsUrl, {
      ...this.forwardedCredentials(),
      sid: args.sid,
      sms_url:
        process.env.CONVEX_SITE_URL + this.httpPrefix + "/incoming-message",
    });
  }

  /**
   * Lists messages sent or received using this component.
   *
   * @param ctx - The Convex function context.
   * @param args - Optional arguments for listing messages.
   * @param args.limit - The maximum number of messages to retrieve.
   * @returns A promise that resolves with the list of messages.
   */
  async list(
    ctx: QueryCtx | MutationCtx | ActionCtx,
    args?: { limit?: number },
  ) {
    return ctx.runQuery(this.componentApi.messages.list, {
      ...args,
      ...this.forwardedAccountSid(),
    });
  }

  /**
   * Lists messages received using this component.
   *
   * @param ctx - The Convex function context.
   * @param args - Optional arguments for listing messages.
   * @param args.limit - The maximum number of messages to retrieve.
   * @returns A promise that resolves with the list of messages.
   */
  async listIncoming(
    ctx: QueryCtx | MutationCtx | ActionCtx,
    args?: { limit?: number },
  ) {
    return ctx.runQuery(this.componentApi.messages.listIncoming, {
      ...args,
      ...this.forwardedAccountSid(),
    });
  }

  /**
   * Lists messages sent using this component.
   *
   * @param ctx - The Convex function context.
   * @param args - Optional arguments for listing messages.
   * @param args.limit - The maximum number of messages to retrieve.
   * @returns A promise that resolves with the list of messages.
   */
  async listOutgoing(
    ctx: QueryCtx | MutationCtx | ActionCtx,
    args?: { limit?: number },
  ) {
    return ctx.runQuery(this.componentApi.messages.listOutgoing, {
      ...args,
      ...this.forwardedAccountSid(),
    });
  }

  /**
   * Retrieves a message by its Twilio SID.
   *
   * @param ctx - The Convex function context.
   * @param args - The arguments for retrieving the message.
   * @param args.sid - The SID of the message to retrieve.
   * @returns A promise that resolves with the message details.
   */
  async getMessageBySid(
    ctx: QueryCtx | MutationCtx | ActionCtx,
    args: { sid: string },
  ) {
    return ctx.runQuery(this.componentApi.messages.getBySid, {
      ...this.forwardedAccountSid(),
      sid: args.sid,
    });
  }

  /**
   * Retrieves messages sent to a specific phone number using the component.
   *
   * @param ctx - The Convex function context.
   * @param args - The arguments for retrieving the messages.
   * @param args.to - The recipient's phone number.
   * @param args.limit - Optional. The maximum number of messages to retrieve.
   * @returns A promise that resolves with the list of messages.
   */
  async getMessagesTo(
    ctx: QueryCtx | MutationCtx | ActionCtx,
    args: { to: string; limit?: number },
  ) {
    return ctx.runQuery(this.componentApi.messages.getTo, {
      ...args,
      ...this.forwardedAccountSid(),
    });
  }

  /**
   * Retrieves messages received from a specific phone number using the component.
   *
   * @param ctx - The Convex function context.
   * @param args - The arguments for retrieving the messages.
   * @param args.from - The sender's phone number.
   * @param args.limit - Optional. The maximum number of messages to retrieve.
   * @returns A promise that resolves with the list of messages.
   */
  async getMessagesFrom(
    ctx: QueryCtx | MutationCtx | ActionCtx,
    args: { from: string; limit?: number },
  ) {
    return ctx.runQuery(this.componentApi.messages.getFrom, {
      ...args,
      ...this.forwardedAccountSid(),
    });
  }

  /**
   * Retrieves messages sent to or received from a specific phone number using the component.
   *
   * @param ctx - The Convex function context.
   * @param args - The arguments for retrieving the messages.
   * @param args.counterparty - The recipient's or sender's phone number.
   * @param args.limit - Optional. The maximum number of messages to retrieve.
   * @returns A promise that resolves with the list of messages.
   */
  async getMessagesByCounterparty(
    ctx: QueryCtx | MutationCtx | ActionCtx,
    args: { counterparty: string; limit?: number },
  ) {
    return ctx.runQuery(this.componentApi.messages.getByCounterparty, {
      ...args,
      ...this.forwardedAccountSid(),
    });
  }
}
export default Twilio;

// on the Convex backend.
declare global {
  const Convex: Record<string, unknown>;
}

if (typeof Convex === "undefined") {
  throw new Error(
    "this is Convex backend code, but it's running somewhere else!",
  );
}

type QueryCtx = Pick<GenericQueryCtx<GenericDataModel>, "runQuery">;
type MutationCtx = Pick<
  GenericMutationCtx<GenericDataModel>,
  "runQuery" | "runMutation"
>;
type ActionCtx = Pick<
  GenericActionCtx<GenericDataModel>,
  "runQuery" | "runMutation" | "runAction"
>;
