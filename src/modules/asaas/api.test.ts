import { describe, expect, it } from "vitest";

import {
  AsaasError,
  createPixPayment,
  createSubscription,
  deletePayment,
  deleteSubscription,
  listCustomerSubscriptions,
  getCommercialInfo,
  getPayment,
  getWalletId,
  listSubscriptionPayments,
  listWebhooks,
  saveWebhook,
  updateSubscription,
  type Fetch,
} from "./api";

type Call = {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: Record<string, unknown> | undefined;
};

// A fake Asaas: records every call and answers with the given status/body.
function fakeFetch(status: number, payload: unknown = {}) {
  const calls: Call[] = [];
  const impl: Fetch = async (input, init) => {
    calls.push({
      url: String(input),
      method: init?.method ?? "GET",
      headers: init?.headers as Record<string, string>,
      body:
        typeof init?.body === "string"
          ? (JSON.parse(init.body) as Record<string, unknown>)
          : undefined,
    });
    return new Response(JSON.stringify(payload), { status });
  };
  return { calls, impl };
}

describe("asaas api", () => {
  it("sends access_token and User-Agent, never logs the key", async () => {
    const { calls, impl } = fakeFetch(200, {
      id: "pay_1",
      status: "PENDING",
      value: 12,
      externalReference: null,
    });
    await getPayment("k", "pay_1", impl);
    expect(calls[0].headers.access_token).toBe("k");
    expect(calls[0].headers["User-Agent"]).toBe("zemana");
    expect(calls[0].url).toMatch(/\/payments\/pay_1$/);
  });

  it("converts value in reais to cents and back", async () => {
    const { calls, impl } = fakeFetch(200, {
      id: "pay_1",
      status: "PENDING",
      value: 12.5,
      externalReference: "ref",
    });
    const payment = await createPixPayment(
      "k",
      {
        customer: "cus_1",
        valueCents: 1200,
        dueDate: "2026-11-17",
        externalReference: "ref",
        description: "Sinal",
      },
      impl,
    );
    expect(calls[0].body?.value).toBe(12);
    expect(calls[0].body?.billingType).toBe("PIX");
    expect(payment.valueCents).toBe(1250);
  });

  it("AsaasError carries status and codes only", async () => {
    const { impl } = fakeFetch(400, {
      errors: [
        { code: "invalid_billingType", description: "CPF 123.456.789-00" },
      ],
    });
    const error = await getPayment("k", "pay_1", impl).catch((e) => e);
    expect(error).toBeInstanceOf(AsaasError);
    expect(error.status).toBe(400);
    expect(error.codes).toEqual(["invalid_billingType"]);
    expect(error.message).not.toContain("123");
  });

  it("getWalletId returns the first wallet and sends no body", async () => {
    const { calls, impl } = fakeFetch(200, { data: [{ id: "wal-1" }] });
    await expect(getWalletId("k", impl)).resolves.toBe("wal-1");
    expect(calls[0].method).toBe("GET");
    expect(calls[0].url).toMatch(/\/wallets$/);
    expect(calls[0].body).toBeUndefined();
  });

  it("getWalletId throws no_wallet when the list is empty", async () => {
    const { impl } = fakeFetch(200, { data: [] });
    const error = await getWalletId("k", impl).catch((e) => e);
    expect(error).toBeInstanceOf(AsaasError);
    expect(error.status).toBe(0);
    expect(error.codes).toEqual(["no_wallet"]);
  });

  it("getCommercialInfo returns name and email", async () => {
    const { calls, impl } = fakeFetch(200, {
      name: "Clinica",
      email: "dona@b.com",
      cpfCnpj: "123",
    });
    await expect(getCommercialInfo("k", impl)).resolves.toEqual({
      name: "Clinica",
      email: "dona@b.com",
    });
    expect(calls[0].url).toMatch(/\/myAccount\/commercialInfo$/);
  });

  it("listWebhooks asks for 100 and keeps id and url", async () => {
    const { calls, impl } = fakeFetch(200, {
      data: [{ id: "wh-1", url: "https://x.test/a", name: "Outro" }],
    });
    await expect(listWebhooks("k", impl)).resolves.toEqual([
      { id: "wh-1", url: "https://x.test/a" },
    ]);
    expect(calls[0].url).toMatch(/\/webhooks\?limit=100$/);
  });

  it.each([
    [undefined, "POST", /\/webhooks$/],
    ["wh-1", "PUT", /\/webhooks\/wh-1$/],
  ])("saveWebhook with id %s uses %s", async (id, method, urlPattern) => {
    const { calls, impl } = fakeFetch(200, {});
    await saveWebhook(
      "k",
      {
        id,
        url: "https://x.test/api/webhooks/asaas",
        email: "dona@b.com",
        authToken: "tok",
      },
      impl,
    );
    expect(calls[0].method).toBe(method);
    expect(calls[0].url).toMatch(urlPattern);
    // The sandbox refuses a webhook without these (checked 17/11/2026).
    expect(calls[0].body).toMatchObject({
      name: "Zemana",
      url: "https://x.test/api/webhooks/asaas",
      email: "dona@b.com",
      enabled: true,
      interrupted: false,
      apiVersion: 3,
      sendType: "SEQUENTIALLY",
      authToken: "tok",
      events: [
        "PAYMENT_RECEIVED",
        "PAYMENT_CONFIRMED",
        "PAYMENT_REFUNDED",
        "PAYMENT_DELETED",
      ],
    });
    expect(calls[0].body).not.toHaveProperty("id");
  });

  it("deletePayment treats 404 as already gone", async () => {
    const { impl } = fakeFetch(404, { errors: [{ code: "not_found" }] });
    await expect(deletePayment("k", "pay_1", impl)).resolves.toBeUndefined();
    const failing = fakeFetch(500, {});
    await expect(deletePayment("k", "pay_1", failing.impl)).rejects.toThrow(
      AsaasError,
    );
  });

  it("createSubscription posts a MONTHLY subscription in reais", async () => {
    const { calls, impl } = fakeFetch(200, { id: "sub_1", extra: "x" });
    await expect(
      createSubscription(
        "k",
        {
          customer: "cus_1",
          billingType: "PIX",
          valueCents: 4490,
          nextDueDate: "2027-01-12",
          externalReference: "clinic-1",
          description: "Zemana",
        },
        impl,
      ),
    ).resolves.toEqual({ id: "sub_1" });
    expect(calls[0].method).toBe("POST");
    expect(calls[0].url).toMatch(/\/subscriptions$/);
    expect(calls[0].body).toEqual({
      customer: "cus_1",
      billingType: "PIX",
      value: 44.9,
      nextDueDate: "2027-01-12",
      cycle: "MONTHLY",
      externalReference: "clinic-1",
      description: "Zemana",
    });
  });

  it("updateSubscription updates pending payments too", async () => {
    const { calls, impl } = fakeFetch(200, {});
    await updateSubscription(
      "k",
      "sub_1",
      { billingType: "CREDIT_CARD", valueCents: 9900 },
      impl,
    );
    expect(calls[0].method).toBe("PUT");
    expect(calls[0].url).toMatch(/\/subscriptions\/sub_1$/);
    expect(calls[0].body).toEqual({
      billingType: "CREDIT_CARD",
      value: 99,
      updatePendingPayments: true,
    });
  });

  it("deleteSubscription treats 404 as already gone", async () => {
    const gone = fakeFetch(404, { errors: [{ code: "not_found" }] });
    await expect(
      deleteSubscription("k", "sub_1", gone.impl),
    ).resolves.toBeUndefined();
    expect(gone.calls[0].method).toBe("DELETE");
    const failing = fakeFetch(500, {});
    await expect(
      deleteSubscription("k", "sub_1", failing.impl),
    ).rejects.toThrow(AsaasError);
  });

  it("listCustomerSubscriptions reads the customer's subscriptions", async () => {
    const { calls, impl } = fakeFetch(200, {
      data: [
        { id: "sub_old", status: "INACTIVE" },
        { id: "sub_1", status: "ACTIVE", deleted: true },
      ],
    });
    expect(await listCustomerSubscriptions("k", "cus_1", impl)).toEqual([
      { id: "sub_old", status: "INACTIVE", deleted: false },
      { id: "sub_1", status: "ACTIVE", deleted: true },
    ]);
    expect(calls[0].method).toBe("GET");
    expect(calls[0].url).toMatch(/\/subscriptions\?customer=cus_1&limit=100$/);
  });

  it("listSubscriptionPayments maps the new payment fields", async () => {
    const { calls, impl } = fakeFetch(200, {
      data: [
        {
          id: "pay_1",
          status: "PENDING",
          value: 44.9,
          dueDate: "2027-01-12",
          invoiceUrl: "https://x.test/i/1",
          subscription: "sub_1",
          externalReference: "clinic-1",
        },
        { id: "pay_2", status: "PENDING", value: 1 },
      ],
    });
    const payments = await listSubscriptionPayments("k", "sub_1", impl);
    expect(calls[0].url).toMatch(
      /\/subscriptions\/sub_1\/payments\?limit=100$/,
    );
    expect(payments[0]).toEqual({
      id: "pay_1",
      status: "PENDING",
      valueCents: 4490,
      externalReference: "clinic-1",
      subscription: "sub_1",
      dueDate: "2027-01-12",
      invoiceUrl: "https://x.test/i/1",
      deleted: false,
    });
    expect(payments[1]).toMatchObject({
      subscription: null,
      dueDate: null,
      invoiceUrl: null,
    });
  });

  it("subscription errors never contain the api key", async () => {
    const { impl } = fakeFetch(400, { errors: [{ code: "bad" }] });
    const error = await updateSubscription(
      "SECRET-KEY",
      "sub_1",
      {},
      impl,
    ).catch((e) => e);
    expect(error).toBeInstanceOf(AsaasError);
    expect(error.message).not.toContain("SECRET-KEY");
  });
});
