import { createServer, type Server } from "node:http";

import { E2E_ASAAS_STUB_PORT } from "../playwright.config";

// A tiny fake of the Asaas endpoints the self-signup uses, in memory. Test
// only: POST /__pay marks every pending payment as received.
type Payment = { id: string; status: string; value: number; ref: string };

// 1x1 transparent PNG.
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

export function startAsaasStub(): Promise<Server> {
  const payments = new Map<string, Payment>();
  let seq = 0;
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      const url = new URL(req.url ?? "/", "http://stub");
      const path = url.pathname;
      const send = (body: unknown, status = 200) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(body));
      };
      const id = path.split("/")[2];
      if (req.method === "POST" && path === "/__pay") {
        for (const p of payments.values()) p.status = "RECEIVED";
        return send({ ok: true });
      }
      if (req.method === "POST" && path === "/customers") {
        return send({ id: `cus_stub_${++seq}` });
      }
      if (req.method === "POST" && path === "/payments") {
        const body = JSON.parse(raw) as {
          value: number;
          externalReference: string;
        };
        const payment = {
          id: `pay_stub_${++seq}`,
          status: "PENDING",
          value: body.value,
          ref: body.externalReference,
        };
        payments.set(payment.id, payment);
        return send(toJson(payment));
      }
      const payment = payments.get(id ?? "");
      if (req.method === "GET" && path.endsWith("/pixQrCode") && payment) {
        return send({
          payload: "00020126-pix-copia-e-cola-de-teste",
          encodedImage: PNG,
          expirationDate: "2099-01-01 00:00:00",
        });
      }
      if (req.method === "GET" && path.startsWith("/payments/") && payment) {
        return send(toJson(payment));
      }
      if (req.method === "POST" && path === "/subscriptions") {
        return send({ id: `sub_stub_${++seq}` });
      }
      if (req.method === "PUT" && path.startsWith("/subscriptions/")) {
        return send({ id });
      }
      if (req.method === "GET" && path === "/subscriptions") {
        return send({ data: [] });
      }
      send({ errors: [{ code: "not_found" }] }, 404);
    });
  });
  return new Promise((resolve) =>
    server.listen(E2E_ASAAS_STUB_PORT, "127.0.0.1", () => resolve(server)),
  );
}

function toJson(p: Payment) {
  return {
    id: p.id,
    status: p.status,
    value: p.value,
    externalReference: p.ref,
  };
}
