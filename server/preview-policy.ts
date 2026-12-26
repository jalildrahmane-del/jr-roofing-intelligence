// Local and private Codespaces preview are the only supported exposure modes.
// This is not a deployment authenticator: Codespaces itself must enforce private
// port access. Do not infer production approval from a valid preview hostname.
export type PreviewPolicy = Readonly<{
  port: number;
  bindHost: "127.0.0.1" | "0.0.0.0";
  forwardedHost: string | null;
}>;

export function previewPolicy(env: NodeJS.ProcessEnv = process.env): PreviewPolicy {
  const rawPort = env.PORT || "3000";
  if (!/^[1-9]\d{0,4}$/.test(rawPort) || Number(rawPort) > 65535)
    throw Error("Invalid preview PORT; expected an integer from 1 to 65535");
  const port = Number(rawPort);
  const mode = env.JR_PREVIEW_MODE || "local";
  if (mode === "local")
    return Object.freeze({ port, bindHost: "127.0.0.1", forwardedHost: null });
  if (mode !== "private-codespaces")
    throw Error("Unsupported deployment mode; only local and private Codespaces preview are enabled");
  const name = env.CODESPACE_NAME || "";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || `${name}-${port}`.length > 63)
    throw Error("Private Codespaces preview requires a valid Codespaces name");
  if (env.JR_PRIVATE_PORT_CONFIRMED !== "1")
    throw Error("Private Codespaces preview requires explicit confirmation of private port visibility");
  return Object.freeze({
    port,
    bindHost: "0.0.0.0",
    forwardedHost: `${name}-${port}.app.github.dev`,
  });
}

export function previewOrigin(policy: PreviewPolicy, host: string | undefined, remote: string | undefined): string | null {
  if (!host) return null;
  if (policy.forwardedHost && host === policy.forwardedHost)
    return `https://${host}`;
  // Never trust a localhost Host header from a non-loopback connection, nor
  // accept a caller-selected X-Forwarded-Host or X-Forwarded-Proto.
  if (/^(?:127\.0\.0\.1|localhost)(?::[0-9]{1,5})?$/.test(host) &&
      /^(?:127\.0\.0\.1|::ffff:127\.0\.0\.1|::1)$/.test(remote || ""))
    return `http://${host}`;
  return null;
}
