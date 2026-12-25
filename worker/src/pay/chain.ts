import {
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  fallback,
  getAddress,
  http,
  keccak256,
  namehash,
  parseAbi,
  parseGwei,
  toBytes,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { mainnet } from "viem/chains";
import type { Env } from "./env";

export const REGISTRAR_ABI = parseAbi([
  "function isAvailable(bytes32 parentNode, string label) view returns (bool)",
  "function fulfiller() view returns (address)",
  "function orderNode(bytes32 orderRef) view returns (bytes32)",
  "function custodyOrder(bytes32 node) view returns (bytes32)",
  "function mintCustodial(bytes32 parentNode, string label, bytes contenthash, bytes32 orderRef) returns (bytes32)",
  "function releaseCustodial(bytes32 parentNode, string label, address to)",
]);

export const NAME_WRAPPER = "0xD4416b13d2b3a9aBae7AcD5D6C2BbDBE25686401" as const;
export const WRAPPER_ABI = parseAbi(["function ownerOf(uint256 id) view returns (address)"]);

/**
 * viem sleeps for as long as a Retry-After header says, with no upper limit, and some RPCs ask
 * for ~1000 seconds. Dropping a long one leaves viem's own short backoff.
 */
const rpcFetch: typeof fetch = async (input, init) => {
  const res = await fetch(input, init);
  const after = res.headers.get("retry-after");
  if (!after || Number(after) <= 1) return res;
  const headers = new Headers(res.headers);
  headers.delete("retry-after");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
};

/**
 * RPC_URL first, then each backup. Any one of them may answer any one request, and a backup can
 * be a block or two behind, so a decision that needs two reads must make them in one call: see
 * mintState and custodyState.
 *
 * Bounded so that a queue run with every server down ends well inside its 60 s lease.
 */
function rpcs(env: Env) {
  const backups = (env.RPC_BACKUP_URLS ?? "").split(",").map((u) => u.trim()).filter(Boolean);
  return fallback(
    [env.RPC_URL, ...backups].map((u) => http(u, { retryCount: 0, timeout: 4_000, fetchFn: rpcFetch })),
    { retryCount: 1 },
  );
}

export function chain(env: Env) {
  const account = privateKeyToAccount(env.FULFILLER_PRIVATE_KEY as Hex);
  const transport = rpcs(env);
  return {
    account,
    registrar: getAddress(env.REGISTRAR_ADDRESS),
    pub: createPublicClient({ chain: mainnet, transport }),
    wallet: createWalletClient({ account, chain: mainnet, transport }),
  };
}
export type Chain = ReturnType<typeof chain>;

/** The on-chain key for an order. Derived from Stripe's session id, which is unique per payment. */
export const orderRefFor = (stripeSessionId: string): Hex => keccak256(toBytes(stripeSessionId));

export const nodeOf = (parent: string, label: string): Hex => namehash(`${label}.${parent}`);

export function isAvailable(c: Chain, parent: string, label: string): Promise<boolean> {
  return c.pub.readContract({
    address: c.registrar, abi: REGISTRAR_ABI, functionName: "isAvailable", args: [namehash(parent), label],
  });
}

/**
 * Whether this order already minted, and whether its name is free, as of one block. Read
 * separately, an up-to-date "taken" (by our own mint) and an out-of-date "not minted" would add
 * up to refunding a buyer who has their name.
 */
export async function mintState(c: Chain, parent: string, label: string, orderRef: Hex) {
  const [node, available] = await c.pub.multicall({
    allowFailure: false,
    contracts: [
      { address: c.registrar, abi: REGISTRAR_ABI, functionName: "orderNode", args: [orderRef] },
      { address: c.registrar, abi: REGISTRAR_ABI, functionName: "isAvailable", args: [namehash(parent), label] },
    ],
  });
  return { node, available };
}

/** The custody record and the holder of a name, as of one block, for the same reason. */
export async function custodyState(c: Chain, node: Hex) {
  const [custody, owner] = await c.pub.multicall({
    allowFailure: false,
    contracts: [
      { address: c.registrar, abi: REGISTRAR_ABI, functionName: "custodyOrder", args: [node] },
      { address: NAME_WRAPPER, abi: WRAPPER_ABI, functionName: "ownerOf", args: [BigInt(node)] },
    ],
  });
  return { custody, owner };
}

type RegistrarWrite =
  | { functionName: "mintCustodial"; args: [Hex, string, Hex, Hex] }
  | { functionName: "releaseCustodial"; args: [Hex, string, Address] };

/**
 * Send a registrar call and return its hash. Signed once, here, so every server is handed the
 * same transaction. One can accept it and lose the reply; the next then answers "already known"
 * or "nonce too low", which is a transaction that was sent, not one that failed.
 */
export async function send(c: Chain, call: RegistrarWrite): Promise<Hex> {
  const tx = await c.wallet.prepareTransactionRequest({
    to: c.registrar, data: encodeFunctionData({ abi: REGISTRAR_ABI, ...call }),
  });
  const serializedTransaction = await c.wallet.signTransaction(tx);
  const hash = keccak256(serializedTransaction);
  try {
    await c.wallet.sendRawTransaction({ serializedTransaction });
  } catch (e) {
    if (/already known|already imported/i.test(String(e))) return hash;
    if (!(await c.pub.getTransaction({ hash }).catch(() => null))) throw e;
  }
  return hash;
}

export async function gasTooHigh(env: Env, c: Chain): Promise<boolean> {
  return (await c.pub.getGasPrice()) > parseGwei(env.MAX_GAS_GWEI);
}

/** The exact text a buyer's wallet signs to prove it can receive the name. Shown to them verbatim. */
export function claimMessage(o: { id: string; parent: string; label: string }, to: Address): string {
  return [
    `PetID: claim ${o.label}.${o.parent}`,
    "",
    "Send this name permanently to my wallet:",
    to,
    "",
    `Order ${o.id}`,
  ].join("\n");
}
