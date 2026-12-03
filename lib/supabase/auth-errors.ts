export type AuthVerificationError = {
  errorCode: string | null;
  errorName: string | null;
  errorStatus: number | null;
};

export function isAuthVerificationUnavailable(auth: AuthVerificationError) {
  return auth.errorName === "AuthRetryableFetchError"
    || auth.errorStatus === 429
    || (auth.errorStatus !== null && auth.errorStatus >= 500)
    || (auth.errorName !== null && auth.errorStatus === null && auth.errorName !== "AuthSessionMissingError" && auth.errorCode === null);
}
