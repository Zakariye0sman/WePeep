// A phone, in software, for testing passkeys: it holds a real P-256 key and answers as a phone's browser would, so a test
// goes through the real checks. `settings` make it answer as something that should be refused.
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";

import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";

import { siteBase } from "@/lib/site/share";

const sha256 = (data: Buffer | string) => createHash("sha256").update(data).digest();
export const url = (data: Buffer | string) => Buffer.from(data).toString("base64url");

/** A phone: a real key, and answers made as a phone's browser makes them. */
export class Phone {
  readonly keys = generateKeyPairSync("ec", { namedCurve: "P-256" });
  readonly id = randomBytes(32);
  count = 0;
  constructor(
    readonly settings: { origin?: string; rpId?: string; verified?: boolean; present?: boolean } = {},
  ) {}

  private get origin() { return this.settings.origin ?? siteBase().origin; }
  private get rpId() { return this.settings.rpId ?? siteBase().hostname; }
  private flags(attested: boolean) {
    return (this.settings.present === false ? 0 : 0x01) | (this.settings.verified === false ? 0 : 0x04) | (attested ? 0x40 : 0);
  }
  private counter() {
    const bytes = Buffer.alloc(4);
    bytes.writeUInt32BE(this.count);
    return bytes;
  }
  private clientData(type: string, challenge: string) {
    return JSON.stringify({ type, challenge, origin: this.origin, crossOrigin: false });
  }

  /** navigator.credentials.create: a new key, with no attestation. */
  make(challenge: string): RegistrationResponseJSON {
    const jwk = this.keys.publicKey.export({ format: "jwk" });
    const x = Buffer.from(jwk.x!, "base64url"), y = Buffer.from(jwk.y!, "base64url");
    // (CBOR by hand: a COSE EC2 key on P-256 for ES256, then the "none" attestation object around the authenticator data)
    const cose = Buffer.concat([Buffer.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21, 0x58, 0x20]), x, Buffer.from([0x22, 0x58, 0x20]), y]);
    const idLength = Buffer.alloc(2);
    idLength.writeUInt16BE(this.id.length);
    const authData = Buffer.concat([sha256(this.rpId), Buffer.from([this.flags(true)]), this.counter(), Buffer.alloc(16), idLength, this.id, cose]);
    const dataLength = Buffer.alloc(2);
    dataLength.writeUInt16BE(authData.length);
    const attestation = Buffer.concat([
      Buffer.from([0xa3, 0x63]), Buffer.from("fmt"), Buffer.from([0x64]), Buffer.from("none"),
      Buffer.from([0x67]), Buffer.from("attStmt"), Buffer.from([0xa0]),
      Buffer.from([0x68]), Buffer.from("authData"), Buffer.from([0x59]), dataLength, authData,
    ]);
    return {
      id: url(this.id),
      rawId: url(this.id),
      type: "public-key",
      clientExtensionResults: {},
      response: { clientDataJSON: url(this.clientData("webauthn.create", challenge)), attestationObject: url(attestation), transports: ["internal"] },
    };
  }

  /** navigator.credentials.get: an answer signed with the key. */
  answer(challenge: string, signer = this.keys.privateKey): AuthenticationResponseJSON {
    const clientData = this.clientData("webauthn.get", challenge);
    const authData = Buffer.concat([sha256(this.rpId), Buffer.from([this.flags(false)]), this.counter()]);
    return {
      id: url(this.id),
      rawId: url(this.id),
      type: "public-key",
      clientExtensionResults: {},
      response: { clientDataJSON: url(clientData), authenticatorData: url(authData), signature: url(sign("sha256", Buffer.concat([authData, sha256(clientData)]), signer)) },
    };
  }
}
