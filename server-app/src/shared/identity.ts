// Identity verification vocabulary shared by server-app and server-admin. Types and consts only.

export type IdDocType = "passport" | "id_card";

export type IdCheckCode = "unreadable" | "unsupported" | "expired" | "name_mismatch" | "already_used";

export const ID_CHECK_MESSAGES: Record<IdCheckCode, string> = {
  unreadable: "We could not read the document. Upload a sharp, well-lit photo where the two or three lines at the bottom are fully visible",
  unsupported: "This document is not supported. Use a Romanian ID card or a passport with a machine-readable zone",
  expired: "This document has expired",
  name_mismatch: "The name on the document does not match your account name",
  already_used: "This document is already used by another account",
};

export type IdVerificationView = {
  verified: boolean;
  docType: IdDocType;
  issuingCountry: string;
  expiresOn: string;
  verifiedAt: string;
};
