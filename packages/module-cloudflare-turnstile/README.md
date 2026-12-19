# MageObsidian Cloudflare Turnstile (`mage-obsidian/module-cloudflare-turnstile`)

Cloudflare Turnstile as one more captcha type of Magento's ReCaptcha framework, rendered by the MageObsidian storefront. It is not a parallel system: the per-form settings Magento already has (customer login, create account, forgot password, contact, newsletter, product review, send to friend, place order, coupon code, wishlist sharing) select it, and the storefront slots, the checkout island and the login enhancer keep working unchanged.

## Requirements

- MageObsidian 4.6 or later (`module-storefront`, `module-modern-frontend`, `module-modern-frontend-twig`).
- Magento's `Magento_ReCaptchaUi`, `Magento_ReCaptchaFrontendUi`, `Magento_ReCaptchaAdminUi`, `Magento_ReCaptchaValidationApi` and `Magento_ReCaptchaValidation` modules enabled, plus the per-form ones you want to protect (`Magento_ReCaptchaCustomer`, `Magento_ReCaptchaContact`, `Magento_ReCaptchaCheckout`, ...).
- A Turnstile widget in the Cloudflare dashboard whose hostname list contains the storefront host.

## Setup

1. In the Cloudflare dashboard, create a Turnstile widget for the storefront hostname. Any widget mode works (Managed, Non-Interactive or Invisible). Copy the site key and the secret key.
2. Install the package and enable the module:

   ```bash
   composer require mage-obsidian/module-cloudflare-turnstile
   bin/magento module:enable MageObsidian_CloudflareTurnstile
   bin/magento setup:upgrade
   ```

3. In the admin, open **Stores > Configuration > Security > Google reCAPTCHA Storefront > Cloudflare Turnstile** and fill in the keys, at the website scope. The secret key is stored encrypted. The same can be done from the command line, where `config:set` encrypts the secret the same way the admin does:

   ```bash
   bin/magento config:set --scope=websites --scope-code=base recaptcha_frontend/type_turnstile/public_key 0x4AAAA...
   bin/magento config:set --scope=websites --scope-code=base recaptcha_frontend/type_turnstile/private_key 0x4AAAA...
   ```

   Use `config:sensitive:set` only on a store that keeps its configuration in `app/etc` (after `app:config:dump`): it refuses with "There are no sensitive configurations to fill" anywhere else, and it writes the secret to `app/etc/env.php` in plain text rather than encrypting it in the database.

4. In the **Storefront** group of the same section, choose **Cloudflare Turnstile** in the "Enable for ..." selector of every form you want to protect.
5. Rebuild the theme and clean the caches:

   ```bash
   bin/magento mage-obsidian:frontend:config --generate
   bin/magento cache:clean config full_page block_html
   ```

Cloudflare's published test keys always answer `example.com` as the hostname and no action, so the checks described below reject them. Use a real widget on development stores and add the development hostname to its hostname list.

## Settings

| Path (`recaptcha_frontend/type_turnstile/`) | Scope | Meaning |
|---|---|---|
| `public_key` | website | Site key rendered into the page. |
| `private_key` | website | Secret key, encrypted at rest, never sent to the browser. |
| `theme` | website | `auto` (default), `light` or `dark`. |
| `size` | website | `normal` (default), `flexible` or `compact`. |
| `lang` | store view | Widget language, for example `es`. Empty follows the visitor's browser. |

The module also replaces the default text of Magento's storefront failure messages (`recaptcha_frontend/failure_messages/validation_failure_message` and `technical_failure_message`), which name reCAPTCHA, with wording that fits any captcha provider. A store that set its own text in **Failure Messages** keeps it.

## How it works

**Server.** `Model\Frontend\UiConfigProvider` and `Model\Frontend\ValidationConfigProvider` are registered the way Magento's own captcha types are: under `turnstile` in the `frontend` area, where the storefront resolver returns the bare type, and under `frontend_turnstile` in the global scope, where the area-prefixed resolver used by the REST, SOAP and GraphQL APIs (place order, coupons) composes it. `Model\Validator\TurnstileValidator` posts the secret, the token and the visitor address to `https://challenges.cloudflare.com/turnstile/v0/siteverify` with a 5 second timeout (3 for connecting). A plugin on Magento's `ValidatorInterface` hands it every validation whose configuration came from the Turnstile provider and leaves every other type to Magento. Once Cloudflare accepts a token, the answer must also name a `hostname` equal to the host of the secure or the unsecure base URL of the current store view, and, when the validation belongs to a form, an `action` equal to that form's key (`customer_login`, `place_order`, ...), which the browser passes to `turnstile.render()` and mirrors in the slot's `data-action` attribute. A token issued for another host or another form is rejected and logged with the expected and the received value. A missing token, a missing secret, a timeout, a non-200 answer, an answer that is not JSON and a rejection by Cloudflare all fail the validation. The technical ones are logged at error level in `var/log/system.log` without the secret or the token; an expired or reused token is the shopper's mistake and is not logged.

**Browser.** `MageObsidian_CloudflareTurnstile::js/turnstile` registers a provider with the storefront's `recaptcha` module. A slot whose settings name `turnstile` is rendered through it with `turnstile.render()` (explicit rendering, `refresh-expired: auto`), and Cloudflare's `api.js` is only injected when such a slot mounts. The module's own script is added to the page only on store views where Turnstile is selected for at least one form.

**Token transport.** The widget names its response field `g-recaptcha-response`, so Magento's native form handlers find it. The storefront's existing runtime forwards the token the same way it forwards a reCAPTCHA one: the `X-ReCaptcha` header for the REST place order and coupon calls, the `g-recaptcha-response` body field for the ajax login.

**Content Security Policy.** Nothing is allowed in advance and no admin field takes a host. When a Turnstile widget is about to render, `https://challenges.cloudflare.com` is added to `script-src`, `frame-src` and `connect-src` through Magento's `DynamicCollector`, which the framework records per block and replays for cached ones.

## Limits

- Storefront only. Saving Turnstile for an Admin Panel form (Stores > Configuration > Security > Google reCAPTCHA Admin Panel) is rejected with a message naming the forms, and a value that reaches the database by other means is treated as "no captcha" there, so an administrator can never be locked out by it.
- reCAPTCHA v3 style scores do not exist in Turnstile; a failed challenge is a failed validation.
- GraphQL form configuration (`recaptchaFormConfig`) does not list the Turnstile type.

## Tests

```bash
tools/ci-php/vendor/bin/phpunit -c phpunit.packages.xml
cd packages/module-cloudflare-turnstile && pnpm install && pnpm exec vitest run
```
