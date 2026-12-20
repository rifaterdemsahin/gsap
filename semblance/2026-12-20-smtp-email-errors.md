# 🚨 SMTP Email Delivery Errors — `info@deliverypilot.net` & `info@pexabo.com`

- **Date:** 2026-12-20 (10:07 UTC)
- **Vault:** `dp-kv-deliverypilot` (Azure Key Vault)
- **Target Recipient:** `mariannanechypor@gmail.com`
- **Service:** KineticDeck `POST /api/send-email` (`server/index.mjs`)

---

## 1. Error Timeline & Exact Failures

### A. Initial bug — Wrong SMTP host inferred (`smtp.gmail.com` instead of Zoho)
- **Secret pair tested:** `cambridgeaiacademy-smtp-user` (`@deliverypilot.net`) + `cambridgeaiacademy-smtp-password` (length 25)
- **Host used (before fix):** `smtp.gmail.com:587` (because `inferSmtpConfig()` only checked `domain.includes('zoho')`, so `@deliverypilot.net` fell through to the Gmail default).
- **Exact error:**
  ```text
  Invalid login: 535-5.7.8 Username and Password not accepted.
  https://support.google.com/mail/?p=BadCredentials
  ```
- **Code fix applied:** Updated `inferSmtpConfig()` in `server/index.mjs` to route `@deliverypilot.net` and `@cambridgeaiacademy` to `smtp.zoho.eu:465` (SSL).

### B. Zoho SMTP auth failure across all 4 Zoho endpoints
Testing `cambridgeaiacademy-smtp-user` + `cambridgeaiacademy-smtp-password` directly against every standard Zoho SMTP host returned:

| Host | Port | Secure | Result |
| --- | ---: | :---: | --- |
| `smtp.zoho.eu` | 465 | SSL | `FAIL: Invalid login: 535 5.7.8 Authentication Failed` |
| `smtp.zoho.com` | 465 | SSL | `FAIL: Invalid login: 535 5.7.8 Authentication Failed` |
| `smtppro.zoho.eu` | 465 | SSL | `FAIL: Invalid login: 535 5.7.8 Authentication Failed` |
| `smtppro.zoho.com` | 465 | SSL | `FAIL: Invalid login: 535 5.7.8 Authentication Failed` |

**Likely cause:** Zoho rejects the stored 25-character value in `cambridgeaiacademy-smtp-password`. With Zoho Mail (especially with 2FA enabled), SMTP requires:
1. **IMAP/SMTP access enabled** in Zoho Mail → Settings → Mail Accounts → Email Forwarding & POP/IMAP.
2. A **Zoho App-Specific Password** (Security → App Passwords), **or** setting explicit `SMTP_HOST` / `SMTP_PORT` matching the account's exact datacenter (`.eu` / `.com` / `.in` / `.com.au`) and org (`smtppro.zoho.*` for custom-domain paid plans).

### C. `info@pexabo.com` fallback — No SMTP credential in Key Vault
Scanning secret **names** in `dp-kv-deliverypilot` matching `pexabo|zoho|deliverypilot|office|smtp` showed:
- No SMTP password/key secret exists for `info@pexabo.com` (only `squarespace-info-pexabo-com`, `tesco-info-pexabo-com`, and unrelated app/DB secrets).
- Other unrelated mail secrets present (not used without explicit approval): `clearedjobs-smtp-user` / `clearedjobs-smtp-pass`, `GMAIL-OAUTH-*`, `gmail-rifaterdemsahin-password`.

---

## 2. How to Fix Next Time

1. **Generate a fresh Zoho App-Specific Password** for `info@deliverypilot.net` (and verify SMTP Access is enabled in Zoho Mail).
2. Update `cambridgeaiacademy-smtp-password` in Azure Key Vault `dp-kv-deliverypilot` (and sync to `.env.local` + Fly.io secrets via `fly secrets set SMTP_PASS=... SMTP_HOST=smtppro.zoho.eu SMTP_PORT=465` if paid custom domain, or `smtp.zoho.eu`).
3. To enable the **`info@pexabo.com`** fallback automatically, add `pexabo-smtp-user` and `pexabo-smtp-password` (plus optional `pexabo-smtp-host`) to `dp-kv-deliverypilot`.
4. Verify via:
   ```bash
   curl -sS http://127.0.0.1:30417/api/health
   ```
   and confirm `smtpHost` is `smtp.zoho.eu` (or `smtppro.zoho.eu`).

---

## 3. Related Links

- [server/index.mjs](../server/index.mjs)
- [TODO.md](../TODO.md)
- [Azure Key Vault — `dp-kv-deliverypilot`](https://portal.azure.com/#@infodeliverypilot.onmicrosoft.com/resource/subscriptions/b85b029d-9f7c-4c5a-8939-819480780c5d/resourceGroups/deliverypilot-rg/providers/Microsoft.KeyVault/vaults/dp-kv-deliverypilot/overview)
