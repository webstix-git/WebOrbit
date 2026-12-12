# One-click sign-in from the old portal (Lovable) to WebOrbit

People signed in on the old portal click a WebOrbit button and land in WebOrbit already signed in
(https://app.midwestfamilyportal.com, or crm.webstix.com for Webstix people). No password, no email.

## How it works

1. The button calls the old portal's Edge Function **`weborbit-link`**
   ([lovable-weborbit-link.ts](lovable-weborbit-link.ts)). It checks who is signed in there (from their session,
   never from the request) and signs a **ticket**: an HS256 JWT with their id and email, valid **60 seconds**, with a
   random `jti`.
2. The browser opens `https://app.midwestfamilyportal.com/sso#ticket=…`. The ticket sits after `#`, so it never
   reaches a server log.
3. WebOrbit's `/sso` page clears the address bar and sends the ticket to the Edge Function **`sso-lovable`**
   (`supabase/functions/sso-lovable`). That function:
   - checks the signature, issuer `lovable-portal`, audience `weborbit` and the time (60 s, 30 s clock leeway);
   - records the `jti` once in `sso_logins`, so a second use is refused;
   - finds the person by id (imported people kept their old id), else by email; id and email must agree;
   - refuses deactivated people and people who aren't in WebOrbit yet. Nobody is created automatically.
4. It returns a one-time WebOrbit sign-in token (the same mechanism as View as). The page signs in and opens /admin
   (staff) or /portal (clients). Webstix people are passed on to the Webstix site. If staff two-step sign-in is on,
   the usual code step follows.

What the person sees when it doesn't work: "This sign-in link has expired / was already used / isn't valid", "Your
account isn't set up in the new portal yet. Please ask your administrator", or "deactivated", with a button to sign
in with email and password.

## The secret

One random value, **at least 32 characters**, stored as `WEBORBIT_SSO_SECRET` in **both** projects' Edge Function
secrets. Never in code, the browser or chat. To make one: `openssl rand -base64 48`.

- WebOrbit: Supabase dashboard → project → Edge Functions → Secrets (or `npx supabase secrets set` with the CLI).
  Until it is set, `/sso` says "isn't switched on yet".
- Old portal: Lovable → the project's Supabase secrets (Lovable asks for it when it adds the function).

To change the secret, set the new value in both places; tickets signed with the old one stop working at once.

## What to give Lovable

Paste this prompt into Lovable, with the contents of [lovable-weborbit-link.ts](lovable-weborbit-link.ts):

> Add a Supabase Edge Function named `weborbit-link`, using exactly the code below, unchanged. It needs one secret,
> `WEBORBIT_SSO_SECRET` (I will enter the value), and optionally `WEBORBIT_URL` (default
> `https://app.midwestfamilyportal.com`). Keep JWT verification on for this function (only signed-in users may
> call it).
>
> Then change the existing "WebOrbit" icon/button in the sidebar so that clicking it runs the code in "Button" below.
> Show it only to signed-in users.
>
> [paste lovable-weborbit-link.ts here]

### Button

```tsx
// Opens WebOrbit signed in as the current user. The tab is opened during the click so pop-up blockers allow it.
async function openWebOrbit() {
  const tab = window.open("about:blank", "_blank");
  const { data, error } = await supabase.functions.invoke("weborbit-link");
  if (error || !data?.url) {
    tab?.close();
    toast.error("Couldn't open WebOrbit. Please try again.");
    return;
  }
  if (tab) tab.location.href = data.url;
  else window.location.href = data.url;
}
```

## Checking it

- Sign in on the old portal and click the button. You land in WebOrbit signed in.
- Copy the address from that tab before it loads and open it again: "already used".
- Table `sso_logins` (readable by people with `admin.view_audit`; no screen yet) lists every ticket with its outcome
  (`signed_in`, `not_set_up`, `deactivated`, `mismatch`).

Tested on dev 2026-12-12 (17 checks): the button flow for a Midwest rep, a client and a Webstix person; a second use;
expired, wrong secret, edited, wrong audience and long-lived tickets; deactivated and unknown people; an invited
person (becomes active).
