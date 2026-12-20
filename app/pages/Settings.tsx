import { useState, useRef, useId } from "react";
import type { PropsWithChildren, ReactNode } from "react";
import { toast } from "sonner";
import {
  useSettings,
  useUpdateSettings,
  useAuthStatus,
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

function SettingsSection({
  title,
  description,
  children,
}: PropsWithChildren<{ title: string; description: ReactNode }>) {
  return (
    <section className="grid gap-x-10 gap-y-4 border-t border-workshop-border pt-8 first:border-t-0 first:pt-0 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
      <div>
        <h2 className="text-base font-semibold text-slate-100">{title}</h2>
        <div className="mt-1 text-sm leading-relaxed text-slate-400">{description}</div>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

function SettingRow({
  title,
  description,
  labelId,
  children,
}: PropsWithChildren<{ title: string; description: ReactNode; labelId: string }>) {
  return (
    <div className="flex items-center justify-between gap-4 py-4 first:pt-0 last:pb-0 sm:gap-6">
      <div className="min-w-0">
        <p id={labelId} className="text-sm font-medium text-slate-100">
          {title}
        </p>
        <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{description}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Switch({
  checked,
  onChange,
  disabled,
  labelledBy,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  labelledBy: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-workshop-accent disabled:cursor-not-allowed disabled:opacity-60 ${
        checked ? "border-workshop-accent bg-workshop-accent" : "border-slate-600 bg-slate-700"
      }`}
    >
      <span
        className={`inline-block h-4.5 w-4.5 rounded-full bg-white shadow-sm transition-transform ${
          checked ? "translate-x-5.5" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}

function PreferencesCard() {
  const { data: settings, isLoading } = useSettings();
  // One mutation per control, so saving one doesn't lock the other.
  const updateCurrency = useUpdateSettings();
  const updateLookup = useUpdateSettings();
  const currencyLabelId = useId();
  const lookupLabelId = useId();

  if (isLoading || !settings) {
    return (
      <Card>
        <LoadingState />
      </Card>
    );
  }

  // Show the value being saved while the request is in flight; on failure the
  // control falls back to the stored value on its own.
  const currency =
    updateCurrency.isPending && updateCurrency.variables.currency
      ? updateCurrency.variables.currency
      : settings.currency;
  const upcItemDbEnabled =
    updateLookup.isPending && updateLookup.variables.upcItemDbEnabled !== undefined
      ? updateLookup.variables.upcItemDbEnabled
      : settings.upcItemDbEnabled;

  return (
    <Card className="divide-y divide-workshop-border">
      <SettingRow
        title="Display currency"
        labelId={currencyLabelId}
        description="Only changes how prices are formatted. Amounts you've already entered aren't converted."
      >
        <Select
          value={currency}
          onChange={(e) => updateCurrency.mutate({ currency: e.target.value })}
          disabled={updateCurrency.isPending}
          aria-labelledby={currencyLabelId}
          className="w-28"
        >
          {CURRENCIES.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </Select>
      </SettingRow>
      <SettingRow
        title="Barcode lookup"
        labelId={lookupLabelId}
        description="Quick-fills model and paint details from a barcode scan via UPCitemdb's free-tier API. Generic retail data, not hobby-specific, so treat it as a convenience."
      >
        <Switch
          checked={upcItemDbEnabled}
          onChange={(next) => updateLookup.mutate({ upcItemDbEnabled: next })}
          disabled={updateLookup.isPending}
          labelledBy={lookupLabelId}
        />
      </SettingRow>
    </Card>
  );
}

function AccountCard() {
  const { data: auth } = useAuthStatus();
  const changeCredential = useChangeCredential();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUsername.trim() && !newPassword) {
      setFormError("Enter a new username or a new password.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setFormError("New passwords don't match.");
      return;
    }
    setFormError(null);
    changeCredential.mutate({
      currentPassword,
      newUsername: newUsername.trim() || undefined,
      newPassword: newPassword || undefined,
    });
  };

  const error = formError ?? (changeCredential.isError ? changeCredential.error.message : null);

  return (
    <Card className="overflow-hidden p-0!">
      <form onSubmit={handleSubmit}>
        <div className="flex flex-col gap-4 p-4 sm:p-5">
          {auth?.username && (
            <p className="text-sm text-slate-400">
              Signed in as <span className="font-medium text-slate-100">{auth.username}</span>
            </p>
          )}
          <div>
            <FieldLabel htmlFor="account-username">New username</FieldLabel>
            <Input
              id="account-username"
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              autoComplete="username"
              placeholder="Leave blank to keep the current one"
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <FieldLabel htmlFor="account-new-password">New password</FieldLabel>
              <Input
                id="account-new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                minLength={8}
                placeholder="At least 8 characters"
              />
            </div>
            <div>
              <FieldLabel htmlFor="account-confirm-password">Confirm new password</FieldLabel>
              <Input
                id="account-confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                minLength={8}
              />
            </div>
          </div>
          {error && (
            <p role="alert" className="text-sm text-red-400">
              {error}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-3 border-t border-workshop-border bg-workshop-panelmuted/60 p-4 sm:flex-row sm:items-end sm:p-5">
          <div className="flex-1">
            <FieldLabel htmlFor="account-current-password">Current password</FieldLabel>
            <Input
              id="account-current-password"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>
          <Button type="submit" disabled={changeCredential.isPending} className="sm:min-w-36">
            {changeCredential.isPending ? "Updating…" : "Update account"}
          </Button>
        </div>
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
    <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3">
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
        <Button type="button" variant="ghost" onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}

function NewTokenForm({
  onCreated,
  onCancel,
}: {
  onCreated: (token: string) => void;
  onCancel: () => void;
}) {
  const createToken = useCreateApiToken();
  const [name, setName] = useState("");
  const [access, setAccess] = useState<"read" | "write">("read");
  const [expiry, setExpiry] = useState<(typeof EXPIRY_CHOICES)[number]["value"]>("90");
  const [currentPassword, setCurrentPassword] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createToken.mutate(
      {
        name: name.trim(),
        access,
        expiresInDays: expiry === "never" ? null : (Number(expiry) as 30 | 90 | 365),
        currentPassword,
      },
      { onSuccess: (created) => onCreated(created.token) },
    );
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-4 rounded-xl border border-workshop-border bg-workshop-panelmuted/60 p-4"
    >
      <h3 className="text-sm font-semibold text-slate-100">New token</h3>
      <div>
        <FieldLabel htmlFor="token-name">Name</FieldLabel>
        <Input
          id="token-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. MCP server"
          maxLength={100}
          required
          autoFocus
        />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
      {createToken.isError && (
        <p role="alert" className="text-sm text-red-400">
          {createToken.error.message}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={createToken.isPending}>
          {createToken.isPending ? "Creating…" : "Create token"}
        </Button>
      </div>
    </form>
  );
}

function ApiTokensCard() {
  const { data: tokens, isLoading } = useApiTokens();
  const revokeToken = useRevokeApiToken();
  const [formOpen, setFormOpen] = useState(false);
  const [newToken, setNewToken] = useState<string | null>(null);

  const handleRevoke = (id: number, tokenName: string) => {
    if (!confirm(`Revoke "${tokenName}"? Anything using it stops working right away.`)) {
      return;
    }
    revokeToken.mutate(id);
  };

  const count = tokens?.length ?? 0;

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-slate-400">
          {isLoading
            ? ""
            : count === 0
              ? "No tokens yet."
              : `${count} token${count === 1 ? "" : "s"}`}
        </p>
        {!formOpen && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              setNewToken(null);
              setFormOpen(true);
            }}
          >
            New token
          </Button>
        )}
      </div>

      {newToken && <NewTokenNotice token={newToken} onDone={() => setNewToken(null)} />}

      {formOpen && (
        <NewTokenForm
          onCreated={(token) => {
            setNewToken(token);
            setFormOpen(false);
          }}
          onCancel={() => setFormOpen(false)}
        />
      )}

      {isLoading ? (
        <LoadingState />
      ) : (
        count > 0 && (
          <ul className="flex flex-col divide-y divide-workshop-border rounded-xl border border-workshop-border">
            {tokens!.map((t) => {
              const expired = t.expiresAt !== null && Date.parse(t.expiresAt) <= Date.now();
              return (
                <li key={t.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium text-slate-100">{t.name}</span>
                      <Badge tone={t.access === "write" ? "warn" : "neutral"}>
                        {t.access === "write" ? "Read & write" : "Read-only"}
                      </Badge>
                      {expired && <Badge tone="warn">Expired</Badge>}
                    </div>
                    <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-slate-400">
                      <span className="font-mono">mwm_…{t.lastFour}</span>
                      <span>Created {formatDate(t.createdAt)}</span>
                      <span>
                        {t.expiresAt
                          ? `${expired ? "Expired" : "Expires"} ${formatDate(t.expiresAt)}`
                          : "Never expires"}
                      </span>
                      <span>
                        {t.lastUsedAt ? `Last used ${formatDate(t.lastUsedAt)}` : "Never used"}
                      </span>
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRevoke(t.id, t.name)}
                    disabled={revokeToken.isPending}
                    aria-label={`Revoke token ${t.name}`}
                    className="shrink-0 hover:text-red-400"
                  >
                    Revoke
                  </Button>
                </li>
              );
            })}
          </ul>
        )
      )}
    </Card>
  );
}

export default function Settings() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Settings" description="Preferences, sign-in and API access." />

      <div className="flex flex-col gap-8">
        <SettingsSection
          title="Preferences"
          description="How the app formats data and where it looks things up. Changes save straight away."
        >
          <PreferencesCard />
        </SettingsSection>

        <SettingsSection
          title="Account"
          description={
            <>
              <p>Saving signs out every other browser session.</p>
              <p className="mt-2">
                API tokens keep working. If you think your password leaked, also revoke any token
                you don't recognize.
              </p>
            </>
          }
        >
          <AccountCard />
        </SettingsSection>

        <SettingsSection
          title="API tokens"
          description={
            <>
              <p>
                Let a script or another tool use this app's API. A token can reach your catalog,
                inventory and builds, but never your account, backups or settings.
              </p>
              <p className="mt-2">
                Tools send it as an{" "}
                <code className="rounded-sm bg-workshop-panelmuted px-1 py-0.5 text-xs whitespace-nowrap text-slate-300">
                  Authorization: Bearer …
                </code>{" "}
                header.
              </p>
            </>
          }
        >
          <ApiTokensCard />
        </SettingsSection>
      </div>
    </div>
  );
}
