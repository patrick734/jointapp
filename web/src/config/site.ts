/**
 * Every setting for the Jointly site lives here. Until the Jointly contract's address is set, the site shows its
 * pre-launch state.
 */

export const SITE = {
  brand: {
    name: "Jointly",
    ticker: "JOINT",
    tagline: "Shared wallets on Elysium. A group holds HYPE and coins at one address, and nothing leaves it until enough members approve.",
  },

  /** On-chain addresses on Elysium mainnet (chain 99901). Empty = not deployed yet. */
  addresses: {
    jointly: "0x89D9d5288fD0e095cc9785a5B93DA0FCA05725B7" as `0x${string}` | "",
    feeVault: "0x96D4d8677d190c8E476c84E3953F3eCAb88F327C" as `0x${string}` | "",
    /** The $JOINT token, once launched on Montra. */
    token: "0x2ae63ea5d3c540726bbd5732ca0571a2ec8e4049" as `0x${string}` | "",
  },
  /** Block Jointly was deployed at. */
  deployBlock: 20077249,

  /** ElyNames on Elysium, for typing wallets as name.ely and showing names next to wallets. */
  elyNames: {
    resolver: "0xa4E247B5ACE7c8dCD0215018B296e6FBE2AD0B25" as `0x${string}`,
    reverse: "0xCa82F7456C08E7412F5F861D1eBA488428D9f283" as `0x${string}`,
  },

  /** How ipfs:// links (coin metadata and images) are fetched. */
  ipfsGateway: "https://ipfs.io/ipfs/",
  joint: {
    /** Must match the contract's limits. */
    maxMembers: 20,
    maxName: 48,
    maxNote: 140,
    /** Member rows a new wallet starts with. */
    startRows: 3,
    /** How long a proposal stays open, in days (the contract allows 1 hour to 30 days). */
    lifeDays: [1, 3, 7, 30],
    defaultLifeDays: 7,
    /** Proposals a wallet's page loads, newest first. */
    proposalsShown: 50,
    /** Newest proposals checked per wallet when counting what's open in lists. */
    openScan: 20,
    /** Coins every wallet page checks a balance of, besides HYPE and $JOINT and coins its proposals use. */
    watchCoins: [] as `0x${string}`[],
  },
  /** How many of the newest wallets the home page lists. */
  walletsShown: 12,

  links: {
    /** The site's own address: share cards and links on X use it. NEXT_PUBLIC_SITE_URL overrides it. */
    site: process.env.NEXT_PUBLIC_SITE_URL || "https://jointly.example",
    montraTrade: "https://montramarkets.xyz",
    x: "",
    telegram: "",
  },
} as const;

/** Elysium mainnet (Kinetiq's Hyperliquid L2). */
export const ELYSIUM = {
  id: 99901,
  name: "Elysium",
  rpc: process.env.NEXT_PUBLIC_ELYSIUM_RPC_URL || "https://rpc.elysium.kinetiq.xyz",
  explorer: "https://elysium.kinetiq.xyz/explorer",
  multicall3: "0xcA11bde05977b3631167028862bE2a173976CA11" as `0x${string}`,
} as const;

/** Live once the Jointly contract's address is set. */
export const IS_LIVE = Boolean(SITE.addresses.jointly);
