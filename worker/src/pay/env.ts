export interface Env {
  DB: D1Database;

  // [vars] in wrangler.pay.toml
  GOOGLE_CLIENT_ID: string;
  REGISTRAR_ADDRESS: string;
  ALLOWED_ORIGINS: string;
  PRICE_CENTS: string;
  /** What a new shop earns per card registration it refers. Copied onto the shop's row at sign-up. */
  SHOP_COMMISSION_CENTS: string;
  /** A shop's monthly payout is skipped, and rolls over, below this. */
  SHOP_PAYOUT_MIN_CENTS: string;
  /** An order is paid out only once it's this old, so a refund lands before the money leaves. */
  SHOP_PAYOUT_HOLD_DAYS: string;
  MAX_GAS_GWEI: string;
  SITE_URL: string;
  /** This worker's own public origin. Emails link to /qr/<order>.png on it, and
   *  they're sent from cron and webhook contexts where there's no request to infer it from. */
  PUBLIC_URL: string;
  NOTIFY_EMAIL: string;
  NOTIFY_FROM: string;

  // Secrets
  STRIPE_SECRET_KEY: string;
  /** whsec_… of the webhook endpoint pointed at /stripe/webhook. */
  STRIPE_WEBHOOK_SECRET: string;
  /** Random 32+ bytes. Signs session tokens; rotating it signs everyone out. */
  SESSION_SECRET: string;
  /** The fulfiller hot wallet set on PetIDRegistrarV5. Holds gas money and nothing else. */
  FULFILLER_PRIVATE_KEY: string;
  /**
   * A server-side RPC URL. Not a public endpoint — those throttle Cloudflare's
   * shared egress IPs — and not a browser key with an Origin allowlist, since a
   * worker sends no Origin.
   */
  RPC_URL: string;
  /** [vars] Comma-separated keyless RPCs, tried in order when RPC_URL fails. The local tests blank it. */
  RPC_BACKUP_URLS?: string;
  RESEND_API_KEY?: string;
  /**
   * Resend's API origin. Only ever set away from the default to point mail at a
   * local capture server — scripts/email-auth-e2e.mjs needs to read the sign-in
   * code it was sent, and only the code's hash is ever stored.
   */
  RESEND_API_BASE?: string;
  ADMIN_TOKEN?: string;
  /** Stripe's API origin. Only ever changed to point at a local stand-in — scripts/payouts-e2e.mjs. */
  STRIPE_API_BASE?: string;
}
