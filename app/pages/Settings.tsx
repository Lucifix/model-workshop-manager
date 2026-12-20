import { useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import {
  useSettings,
  useUpdateSettings,
  useChangeCredential,
  useApiTokens,
  useCreateApiToken,
  useRevokeApiToken,
} from "../api/client";
import { CURRENCIES } from "../lib/currency";
import {
  Card,
  Badge,
  Button,
  Input,
  Select,
  FieldLabel,
  PageHeader,
  LoadingState,
} from "../components/ui";

function AccountCard() {
  const changeCredential = useChangeCredential();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [mismatch, setMismatch] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword && newPassword !== confirmPassword) {
      setMismatch(true);
      return;
    }
    setMismatch(false);
    changeCredential.mutate({
      currentPassword,
      newUsername: newUsername || undefined,
      newPassword: newPassword || undefined,
    });
  };

  return (
    <Card className="max-w-sm">
      <FieldLabel>Account</FieldLabel>
      <p className="mb-3 text-xs text-slate-400">
        Change your username and/or password. Changing either signs you out of every other browser
        session. API tokens keep working, so if you think your password leaked, also check the API
        tokens below and revoke any you don't recognize.
      </p>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div>
          <FieldLabel>Current password</FieldLabel>
          <Input
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </div>
        <div>
          <FieldLabel>New username (optional)</FieldLabel>
          <Input
            value={newUsername}
            onChange={(e) => setNewUsername(e.target.value)}
            autoComplete="username"
          />
        </div>
        <div>
          <FieldLabel>New password (optional)</FieldLabel>
          <Input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            autoComplete="new-password"
            minLength={8}
          />
        </div>
        {newPassword && (
          <div>
            <FieldLabel>Confirm new password</FieldLabel>
            <Input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              minLength={8}
            />
          </div>
        )}
        {mismatch && <p className="text-sm text-red-400">New passwords don't match.</p>}
        {changeCredential.isError && (
          <p className="text-sm text-red-400">{changeCredential.error.message}</p>
        )}
        <Button type="submit" disabled={changeCredential.isPending} className="mt-1">
          {changeCredential.isPending ? "Updating…" : "Update account"}
        </Button>
      </form>
    </Card>
  );
}

const EXPIRY_CHOICES = [
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "365", label: "1 year" },
  { value: "never", label: "Never" },
] as const;

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString();
}

function NewTokenNotice({ token, onDone }: { token: string; onDone: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);

  const copy = async () => {
    // The Clipboard API only exists on HTTPS or localhost, and this app is
    // often reached over plain HTTP on a LAN — fall back to selecting the
    // text so a normal copy shortcut works.
    try {
      await navigator.clipboard.writeText(token);
      toast.success("Token copied");
    } catch {
      inputRef.current?.select();
      toast("Selected — press Ctrl+C (⌘C on a Mac) to copy");
    }
  };

  return (
    <div className="mb-4 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3">
      <p className="mb-2 text-sm text-emerald-300">
        Copy your new token now. For your security it won't be shown again.
      </p>
      <div className="flex items-center gap-2">
        <Input
          ref={inputRef}
          readOnly
          value={token}
          onFocus={(e) => e.target.select()}
          className="font-mono text-xs"
          aria-label="New API token"
        />
        <Button type="button" variant="secondary" onClick={copy}>
          Copy
        </Button>
      </div>
      <Button type="button" variant="ghost" size="sm" onClick={onDone} className="mt-2">
        Done
      </Button>
    </div>
  );
}

function ApiTokensCard() {
  const { data: tokens, isLoading } = useApiTokens();
  const createToken = useCreateApiToken();
  const revokeToken = useRevokeApiToken();
  const [name, setName] = useState("");
  const [access, setAccess] = useState<"read" | "write">("read");
  const [expiry, setExpiry] = useState<(typeof EXPIRY_CHOICES)[number]["value"]>("90");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newToken, setNewToken] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createToken.mutate(
      {
        name: name.trim(),
        access,
        expiresInDays: expiry === "never" ? null : (Number(expiry) as 30 | 90 | 365),
        currentPassword,
      },
      {
        onSuccess: (created) => {
          setNewToken(created.token);
          setName("");
          setCurrentPassword("");
        },
      },
    );
  };

  const handleRevoke = (id: number, tokenName: string) => {
    if (!confirm(`Revoke "${tokenName}"? Anything using it stops working right away.`)) {
      return;
    }
    revokeToken.mutate(id);
  };

  return (
    <Card className="max-w-xl">
      <FieldLabel>API tokens</FieldLabel>
      <p className="mb-3 text-xs text-slate-400">
        Let a script or another tool use this app's API. A token can reach your catalog, inventory
        and builds — never your account, backups or settings. Tools send it as an{" "}
        <code className="text-slate-300">Authorization: Bearer …</code> header.
      </p>

      {newToken && (
        <NewTokenNotice
          token={newToken}
          onDone={() => {
            setNewToken(null);
            // The mutation keeps its last result, which holds the token.
            createToken.reset();
          }}
        />
      )}

      {isLoading ? (
        <LoadingState />
      ) : tokens && tokens.length > 0 ? (
        <ul className="mb-4 flex flex-col divide-y divide-workshop-border">
          {tokens.map((t) => {
            const expired = t.expiresAt !== null && Date.parse(t.expiresAt) <= Date.now();
            return (
              <li key={t.id} className="flex items-start justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-medium text-slate-100">{t.name}</span>
                    <Badge tone={t.access === "write" ? "warn" : "neutral"}>
                      {t.access === "write" ? "Read & write" : "Read-only"}
                    </Badge>
                    {expired && <Badge tone="warn">Expired</Badge>}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-400">
                    <span className="font-mono">mwm_…{t.lastFour}</span> · Created{" "}
                    {formatDate(t.createdAt)} ·{" "}
                    {t.expiresAt
                      ? `${expired ? "Expired" : "Expires"} ${formatDate(t.expiresAt)}`
                      : "Never expires"}{" "}
                    · {t.lastUsedAt ? `Last used ${formatDate(t.lastUsedAt)}` : "Never used"}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => handleRevoke(t.id, t.name)}
                  disabled={revokeToken.isPending}
                  aria-label={`Revoke token ${t.name}`}
                >
                  Revoke
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mb-4 text-sm text-slate-400">No tokens yet.</p>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div>
          <FieldLabel htmlFor="token-name">Name</FieldLabel>
          <Input
            id="token-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. MCP server"
            maxLength={100}
            required
          />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel htmlFor="token-access">Access</FieldLabel>
            <Select
              id="token-access"
              value={access}
              onChange={(e) => setAccess(e.target.value as "read" | "write")}
            >
              <option value="read">Read-only</option>
              <option value="write">Read & write</option>
            </Select>
          </div>
          <div>
            <FieldLabel htmlFor="token-expiry">Expires after</FieldLabel>
            <Select
              id="token-expiry"
              value={expiry}
              onChange={(e) => setExpiry(e.target.value as typeof expiry)}
            >
              {EXPIRY_CHOICES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <div>
          <FieldLabel htmlFor="token-password">Current password</FieldLabel>
          <Input
            id="token-password"
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </div>
        {createToken.isError && <p className="text-sm text-red-400">{createToken.error.message}</p>}
        <Button type="submit" disabled={createToken.isPending} className="mt-1 self-start">
          {createToken.isPending ? "Creating…" : "Create token"}
        </Button>
      </form>
    </Card>
  );
}

export default function Settings() {
  const { data: settings, isLoading } = useSettings();
  const updateSettings = useUpdateSettings();
  const [currency, setCurrency] = useState("USD");
  const [upcItemDbEnabled, setUpcItemDbEnabled] = useState(false);

  useEffect(() => {
    if (settings) {
      setCurrency(settings.currency);
      setUpcItemDbEnabled(settings.upcItemDbEnabled);
    }
  }, [settings]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Settings" description="App-wide preferences." />

      {isLoading ? (
        <LoadingState />
      ) : (
        <>
          <Card className="max-w-sm">
            <FieldLabel>Display currency</FieldLabel>
            <p className="mb-3 text-xs text-slate-400">
              Only changes how prices are formatted — amounts you've already entered aren't
              converted.
            </p>
            <div className="flex items-center gap-2">
              <Select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                aria-label="Display currency"
              >
                {CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </Select>
              <Button
                onClick={() => updateSettings.mutate({ currency })}
                disabled={updateSettings.isPending || currency === settings?.currency}
                aria-label="Save currency"
              >
                Save
              </Button>
            </div>
          </Card>

          <Card className="max-w-sm">
            <FieldLabel>Barcode lookup</FieldLabel>
            <p className="mb-3 text-xs text-slate-400">
              Quick-fills model and paint details from a barcode scan via UPCitemdb's free-tier API
              (generic retail data, not hobby-specific — a convenience only).
            </p>
            <label className="flex items-center gap-2 text-sm text-slate-300">
              <input
                type="checkbox"
                checked={upcItemDbEnabled}
                onChange={(e) => setUpcItemDbEnabled(e.target.checked)}
                className="h-4 w-4 rounded-sm border-workshop-border accent-workshop-accent"
              />
              Enable barcode lookup
            </label>
            <Button
              onClick={() => updateSettings.mutate({ upcItemDbEnabled })}
              disabled={updateSettings.isPending || upcItemDbEnabled === settings?.upcItemDbEnabled}
              className="mt-3"
              aria-label="Save barcode lookup setting"
            >
              Save
            </Button>
          </Card>

          <AccountCard />

          <ApiTokensCard />
        </>
      )}
    </div>
  );
}
