"use client";
import { fallback, http } from "wagmi";
import { mainnet, sepolia } from "@reown/appkit/networks";
import type { AppKitNetwork } from "@reown/appkit/networks";
import { WagmiAdapter } from "@reown/appkit-adapter-wagmi";
import backupRpcs from "./rpc-backups.json";

export const projectId =
  process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID ??
  "43bdd1b8c477ac4d4a4264a14a8472f8";

export const networks: [AppKitNetwork, ...AppKitNetwork[]] = [mainnet, sepolia];

export const wagmiAdapter = new WagmiAdapter({
  projectId,
  networks,
  transports: {
    // Backups are tried in order when the main RPC fails. scripts/inject-csp.mjs reads the same
    // file: a host missing from the CSP is blocked by the browser without a word.
    [mainnet.id]: fallback(
      [process.env.NEXT_PUBLIC_RPC_URL_MAINNET, ...backupRpcs].map((u) => http(u, { retryCount: 0, timeout: 6_000 })),
      { retryCount: 1 },
    ),
    [sepolia.id]: http(process.env.NEXT_PUBLIC_RPC_URL_SEPOLIA),
  },
  ssr: false,
});

export const wagmiConfig = wagmiAdapter.wagmiConfig;
