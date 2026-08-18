import { createHmac } from "crypto";
import { describe, expect, it } from "vitest";

import { verifyFacebookSignature } from "../../src/utils/verifyFacebookSignature.util";

const APP_SECRET = "b3f1c2a9d8e7f6a5b4c3d2e1f0a9b8c7";

function sign(body: Buffer, secret: string): string {
  return `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
}

describe("verifyFacebookSignature", () => {
  it("aceita uma assinatura válida", () => {
    const body = Buffer.from(JSON.stringify({ object: "page", entry: [] }));
    const signature = sign(body, APP_SECRET);

    expect(verifyFacebookSignature(body, signature, APP_SECRET)).toBe(true);
  });

  it("rejeita quando a assinatura não bate com o corpo", () => {
    const body = Buffer.from(JSON.stringify({ object: "page", entry: [] }));
    const wrongBody = Buffer.from(JSON.stringify({ object: "page", entry: [1] }));
    const signature = sign(wrongBody, APP_SECRET);

    expect(verifyFacebookSignature(body, signature, APP_SECRET)).toBe(false);
  });

  it("rejeita quando a assinatura foi gerada com outro secret", () => {
    const body = Buffer.from(JSON.stringify({ object: "page", entry: [] }));
    const signature = sign(body, "outro-secret-qualquer");

    expect(verifyFacebookSignature(body, signature, APP_SECRET)).toBe(false);
  });

  it("rejeita quando o header não vem", () => {
    const body = Buffer.from("{}");

    expect(verifyFacebookSignature(body, undefined, APP_SECRET)).toBe(false);
  });

  it("rejeita quando o header não tem o prefixo sha256=", () => {
    const body = Buffer.from("{}");

    expect(verifyFacebookSignature(body, "abcdef", APP_SECRET)).toBe(false);
  });
});
