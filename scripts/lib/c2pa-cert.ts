// Makes a certificate that Content Credentials can be signed with (lib/media/provenance.ts): a signing certificate
// and the authority that issued it, both made here. Used by scripts/make-c2pa-cert.ts for a development certificate,
// and by the tests to stand in for a camera maker.
//
// A certificate made here proves only that a file has not changed since it was signed. It does not prove who signed:
// nobody else has vouched for it. For that, a certificate is bought from an authority on the C2PA trust list.
import "reflect-metadata";

import { webcrypto } from "node:crypto";

import * as x509 from "@peculiar/x509";

x509.cryptoProvider.set(webcrypto as unknown as Crypto);

const ALGORITHM = { name: "ECDSA", namedCurve: "P-256", hash: "SHA-256" } as const;
/** "Email protection": one of the uses the standard accepts on a certificate that signs Content Credentials. */
const SIGNING_USE = "1.3.6.1.5.5.7.3.4";

const pemOf = (label: string, der: ArrayBuffer) => `-----BEGIN ${label}-----\n${(Buffer.from(der).toString("base64").match(/.{1,64}/g) ?? []).join("\n")}\n-----END ${label}-----\n`;

export type SigningCertificate = {
  /** the signing certificate followed by the authority's: what C2PA_SIGN_CERT holds */
  chain: string;
  /** the signing certificate's private key (PKCS#8): what C2PA_SIGN_KEY holds */
  key: string;
  /** the authority's certificate alone: what a reader lists under C2PA_TRUST_ANCHORS to recognise this signer */
  authority: string;
};

export async function makeSigningCertificate(organisation: string, options: { days?: number; now?: Date } = {}): Promise<SigningCertificate> {
  const now = options.now ?? new Date();
  const notBefore = new Date(now.getTime() - 60 * 60 * 1000);
  const notAfter = new Date(now.getTime() + (options.days ?? 365) * 24 * 60 * 60 * 1000);
  const serial = () => `01${Buffer.from(webcrypto.getRandomValues(new Uint8Array(8))).toString("hex")}`;
  const name = (common: string) => `CN=${common}, O=${organisation.replace(/[,+="<>#;\\]/g, " ")}`;

  const rootKeys = await webcrypto.subtle.generateKey(ALGORITHM, true, ["sign", "verify"]);
  const root = await x509.X509CertificateGenerator.createSelfSigned({
    serialNumber: serial(),
    name: name(`${organisation} Root`),
    notBefore,
    notAfter,
    signingAlgorithm: ALGORITHM,
    keys: rootKeys as CryptoKeyPair,
    extensions: [
      new x509.BasicConstraintsExtension(true, 1, true),
      new x509.KeyUsagesExtension(x509.KeyUsageFlags.keyCertSign | x509.KeyUsageFlags.cRLSign, true),
      await x509.SubjectKeyIdentifierExtension.create(rootKeys.publicKey as CryptoKey),
    ],
  });

  const leafKeys = await webcrypto.subtle.generateKey(ALGORITHM, true, ["sign", "verify"]);
  const leaf = await x509.X509CertificateGenerator.create({
    serialNumber: serial(),
    subject: name(`${organisation} Content Credentials`),
    issuer: root.subject,
    notBefore,
    notAfter,
    signingAlgorithm: ALGORITHM,
    publicKey: leafKeys.publicKey as CryptoKey,
    signingKey: rootKeys.privateKey as CryptoKey,
    extensions: [
      new x509.BasicConstraintsExtension(false, undefined, true),
      new x509.KeyUsagesExtension(x509.KeyUsageFlags.digitalSignature, true),
      new x509.ExtendedKeyUsageExtension([SIGNING_USE], false),
      await x509.SubjectKeyIdentifierExtension.create(leafKeys.publicKey as CryptoKey),
      await x509.AuthorityKeyIdentifierExtension.create(rootKeys.publicKey as CryptoKey),
    ],
  });

  const authority = root.toString("pem") + "\n";
  return {
    chain: leaf.toString("pem") + "\n" + authority,
    key: pemOf("PRIVATE KEY", await webcrypto.subtle.exportKey("pkcs8", leafKeys.privateKey as CryptoKey)),
    authority,
  };
}
